import { Router } from "express";
import { db, announcements } from "@workspace/db";
import { and, asc, desc, eq, gt, isNull, lte, or, sql } from "drizzle-orm";
import { CreateAnnouncementBody, ReorderAnnouncementsBody } from "@workspace/api-zod";
import { canManageAnnouncements, requireAccount, requireAnnouncementManager, writeGuard } from "../middlewares/auth";
import { parsePreviewDataUrl } from "../lib/system-preview";
import { isHttpsUrl } from "../lib/urls";
import { audit } from "../lib/audit";

const router = Router();
const parseId = (value: unknown) => {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
};

// Everything except the image bytes.
const columns = {
  id: announcements.id, title: announcements.title, summary: announcements.summary, body: announcements.body,
  linkUrl: announcements.linkUrl, visible: announcements.visible, startsAt: announcements.startsAt, endsAt: announcements.endsAt,
  sortOrder: announcements.sortOrder, imageUpdatedAt: announcements.imageUpdatedAt,
  createdByName: announcements.createdByName, createdAt: announcements.createdAt, updatedAt: announcements.updatedAt,
};
const selectRows = () => db.select(columns).from(announcements);
type Row = Awaited<ReturnType<typeof selectRows>>[number];
type Timing = { visible: boolean; startsAt: Date | null; endsAt: Date | null };

const statusOf = (row: Timing, now: Date) =>
  !row.visible ? "hidden" as const
    : row.startsAt && row.startsAt > now ? "scheduled" as const
    : row.endsAt && row.endsAt <= now ? "ended" as const
    : "live" as const;
const isLive = and(
  eq(announcements.visible, true),
  or(isNull(announcements.startsAt), lte(announcements.startsAt, sql`now()`)),
  or(isNull(announcements.endsAt), gt(announcements.endsAt, sql`now()`)),
);
// Versioned by upload time, so browsers can cache each image and still pick up replacements.
const imageUrl = (id: number, updatedAt: Date | null) =>
  updatedAt ? `/api/announcements/${id}/image?v=${updatedAt.getTime()}` : undefined;

const toPublic = (row: Row) => ({
  id: row.id,
  title: row.title,
  summary: row.summary,
  body: row.body,
  ...(row.linkUrl && { linkUrl: row.linkUrl }),
  ...(row.imageUpdatedAt && { imageUrl: imageUrl(row.id, row.imageUpdatedAt) }),
  ...(row.startsAt && { startsAt: row.startsAt }),
  ...(row.endsAt && { endsAt: row.endsAt }),
  authorName: row.createdByName,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
});
const toManaged = (row: Row, now: Date) => ({
  ...toPublic(row),
  visible: row.visible,
  sortOrder: row.sortOrder,
  status: statusOf(row, now),
});

const INVALID = "Enter a title of up to 120 characters. The summary can be up to 300 characters and the details up to 10,000.";
function parseAnnouncement(body: unknown) {
  const parsed = CreateAnnouncementBody.safeParse(body);
  if (!parsed.success) return { error: INVALID };
  const data = parsed.data;
  const title = data.title.trim();
  if (!title) return { error: INVALID };
  const linkUrl = data.linkUrl?.trim() || null;
  if (linkUrl && !isHttpsUrl(linkUrl)) return { error: "Links must be full addresses starting with https://." };
  const toDate = (value: string | null | undefined) => {
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? undefined : date;
  };
  const startsAt = toDate(data.startsAt), endsAt = toDate(data.endsAt);
  if (startsAt === undefined || endsAt === undefined) return { error: "Enter valid start and end dates." };
  if (startsAt && endsAt && endsAt <= startsAt) return { error: "The end date must be after the start date." };
  const image = data.image ? parsePreviewDataUrl(data.image) : undefined;
  if (data.image && !image) return { error: "Upload a PNG, JPEG or WebP image of up to 600 KB." };
  return {
    values: { title, summary: data.summary?.trim() ?? "", body: data.body?.trim() ?? "", linkUrl, visible: data.visible, startsAt, endsAt },
    image,
    removeImage: !!data.removeImage,
  };
}

// What signed-in staff see: live announcements in the chosen order.
router.get("/announcements", requireAccount, async (_req, res) => {
  const rows = await db.select(columns).from(announcements).where(isLive)
    .orderBy(asc(announcements.sortOrder), desc(announcements.id));
  res.set("Cache-Control", "no-store").json(rows.map(toPublic));
});

// Staff only get images of live announcements; managers also see drafts and scheduled ones.
router.get("/announcements/:id/image", requireAccount, async (req, res) => {
  const id = parseId(req.params.id);
  const [row] = id === undefined ? [] : await db.select({
    image: announcements.image, type: announcements.imageType,
    visible: announcements.visible, startsAt: announcements.startsAt, endsAt: announcements.endsAt,
  }).from(announcements).where(eq(announcements.id, id));
  const allowed = row && (canManageAnnouncements(res.locals.account) || statusOf(row, new Date()) === "live");
  if (!allowed || !row.image || !row.type) { res.status(404).json({ error: "This announcement has no image." }); return; }
  res.set({
    "Content-Type": row.type,
    "Cache-Control": "private, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  }).send(row.image);
});

router.get("/manage/announcements", requireAccount, requireAnnouncementManager, async (_req, res) => {
  const now = new Date();
  const rows = await db.select(columns).from(announcements).orderBy(asc(announcements.sortOrder), desc(announcements.id));
  res.set("Cache-Control", "no-store").json(rows.map(row => toManaged(row, now)));
});

router.post("/manage/announcements", writeGuard, requireAccount, requireAnnouncementManager, async (req, res) => {
  const input = parseAnnouncement(req.body);
  if ("error" in input) { res.status(400).json({ error: input.error }); return; }
  const now = new Date();
  const row = await db.transaction(async tx => {
    // New announcements go first in the carousel.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('lenog:announcement-order'))`);
    const [{ first }] = await tx.select({ first: sql<number | null>`min(${announcements.sortOrder})` }).from(announcements);
    const [created] = await tx.insert(announcements).values({
      ...input.values,
      sortOrder: (first === null ? 1 : Number(first)) - 1,
      createdBy: res.locals.account.id,
      createdByName: res.locals.account.fullName,
      createdAt: now,
      updatedAt: now,
      ...(input.image && { image: input.image.bytes, imageType: input.image.type, imageUpdatedAt: now }),
    }).returning(columns);
    await audit(res, "announcement.created", { type: "announcement", id: created.id, label: created.title }, {
      status: statusOf(created, now), ...(input.image && { withImage: true }),
    }, tx);
    return created;
  });
  res.json(toManaged(row, now));
});

// Registered before /:id so "order" is never read as an id.
router.put("/manage/announcements/order", writeGuard, requireAccount, requireAnnouncementManager, async (req, res) => {
  const parsed = ReorderAnnouncementsBody.safeParse(req.body);
  const ids = parsed.success ? parsed.data.ids : [];
  if (!parsed.success || new Set(ids).size !== ids.length) { res.status(400).json({ error: "Send each announcement once, in the new order." }); return; }
  let stale = false;
  await db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('lenog:announcement-order'))`);
    const existing = (await tx.select({ id: announcements.id }).from(announcements)).map(row => row.id);
    if (existing.length !== ids.length || !existing.every(id => ids.includes(id))) { stale = true; return; }
    for (const [index, id] of ids.entries()) {
      await tx.update(announcements).set({ sortOrder: index }).where(eq(announcements.id, id));
    }
    await audit(res, "announcement.reordered", undefined, { count: ids.length }, tx);
  });
  if (stale) { res.status(409).json({ error: "The announcements changed while you were reordering. Refresh and try again." }); return; }
  const now = new Date();
  const rows = await db.select(columns).from(announcements).orderBy(asc(announcements.sortOrder), desc(announcements.id));
  res.json(rows.map(row => toManaged(row, now)));
});

router.put("/manage/announcements/:id", writeGuard, requireAccount, requireAnnouncementManager, async (req, res) => {
  const id = parseId(req.params.id);
  const input = parseAnnouncement(req.body);
  if (id === undefined) { res.status(404).json({ error: "Announcement not found." }); return; }
  if ("error" in input) { res.status(400).json({ error: input.error }); return; }
  const now = new Date();
  const row = await db.transaction(async tx => {
    const [before] = await tx.select(columns).from(announcements).where(eq(announcements.id, id)).for("update");
    if (!before) return undefined;
    const imageChange = input.image
      ? { image: input.image.bytes, imageType: input.image.type, imageUpdatedAt: now }
      : input.removeImage ? { image: null, imageType: null, imageUpdatedAt: null } : {};
    const [updated] = await tx.update(announcements)
      .set({ ...input.values, ...imageChange, updatedAt: now })
      .where(eq(announcements.id, id)).returning(columns);
    const same = (a: unknown, b: unknown) => (a instanceof Date ? a.getTime() : a) === (b instanceof Date ? b.getTime() : b);
    const changed: string[] = (Object.keys(input.values) as (keyof typeof input.values)[]).filter(key => !same(before[key], input.values[key]));
    if (input.image) changed.push("image");
    else if (input.removeImage && before.imageUpdatedAt) changed.push("image");
    if (changed.length) {
      await audit(res, "announcement.updated", { type: "announcement", id, label: updated.title }, {
        changed,
        ...(changed.includes("title") && { previousTitle: before.title }),
        ...(changed.includes("visible") && { visible: updated.visible }),
      }, tx);
    }
    return updated;
  });
  if (!row) { res.status(404).json({ error: "Announcement not found." }); return; }
  res.json(toManaged(row, now));
});

router.delete("/manage/announcements/:id", writeGuard, requireAccount, requireAnnouncementManager, async (req, res) => {
  const id = parseId(req.params.id);
  if (id === undefined) { res.status(404).json({ error: "Announcement not found." }); return; }
  const deleted = await db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('lenog:announcement-order'))`);
    const [row] = await tx.delete(announcements).where(eq(announcements.id, id)).returning({ id: announcements.id, title: announcements.title });
    if (row) await audit(res, "announcement.deleted", { type: "announcement", id: row.id, label: row.title }, undefined, tx);
    return row;
  });
  if (!deleted) { res.status(404).json({ error: "Announcement not found." }); return; }
  res.json({ message: "Announcement removed." });
});

export default router;
