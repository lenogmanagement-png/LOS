import { randomUUID } from "node:crypto";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { and, eq } from "drizzle-orm";
import { db, devDiaryEntries } from "@workspace/db";
import { CreateDevDiaryBody, IngestDevDiariesBody } from "@workspace/api-zod";
import { requireAccount, requireAnnouncementManager, writeGuard } from "../middlewares/auth";
import { audit, writeAudit } from "../lib/audit";
import {
  bearerMatches,
  configuredIngestKeys,
  diaryValues,
  listEntries,
  toManagedEntry,
  toPublicEntry,
  upsertEntries,
  type IngestItem,
} from "../lib/dev-diaries";

// Max Dev Diaries. See lib/dev-diaries.ts for where entries come from.
const router = Router();
const missing = { error: "Diary entry not found." };
const parseId = (value: unknown) => {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 && id <= 2147483647 ? id : undefined;
};
const INVALID = "Enter a title of up to 120 characters, what changed (up to 600), how it helps (up to 1,200), the system, the type and the date it went live.";

function parseInput(body: unknown) {
  const parsed = CreateDevDiaryBody.safeParse(body);
  if (!parsed.success) return { error: INVALID };
  const result = diaryValues(body as Record<string, unknown>, parsed.data);
  if ("error" in result) return result;
  return { values: result.values, visible: parsed.data.visible };
}

// Every signed-in person reads the live entries, newest first.
router.get("/dev-diaries", requireAccount, async (_req, res) => {
  const rows = await listEntries({ includeHidden: false });
  res.set("Cache-Control", "no-store").json({ entries: rows.map(toPublicEntry) });
});

// Announcers, System Admins and superadmins also see hidden entries.
router.get("/manage/dev-diaries", requireAccount, requireAnnouncementManager, async (_req, res) => {
  const rows = await listEntries({ includeHidden: true });
  res.set("Cache-Control", "no-store").json({ entries: rows.map(toManagedEntry) });
});

router.post("/manage/dev-diaries", writeGuard, requireAccount, requireAnnouncementManager, async (req, res) => {
  const input = parseInput(req.body);
  if ("error" in input) { res.status(400).json({ error: input.error }); return; }
  const account = res.locals.account;
  const now = new Date();
  const row = await db.transaction(async tx => {
    const [created] = await tx.insert(devDiaryEntries).values({
      ...input.values,
      visible: input.visible,
      sourceKey: `manual:${randomUUID()}`,
      source: "manual",
      editedAt: now,
      editedByName: account.fullName,
      createdAt: now,
      updatedAt: now,
    }).returning();
    await audit(res, "dev_diary.created", { type: "dev_diary", id: created.id, label: created.title }, { visible: created.visible }, tx);
    return created;
  });
  res.status(201).json(toManagedEntry(row));
});

router.put("/manage/dev-diaries/:id", writeGuard, requireAccount, requireAnnouncementManager, async (req, res) => {
  const id = parseId(req.params.id);
  if (id === undefined) { res.status(404).json(missing); return; }
  const input = parseInput(req.body);
  if ("error" in input) { res.status(400).json({ error: input.error }); return; }
  const account = res.locals.account;
  const now = new Date();
  const row = await db.transaction(async tx => {
    const [before] = await tx.select().from(devDiaryEntries).where(eq(devDiaryEntries.id, id)).for("update");
    if (!before) return undefined;
    const values = { ...input.values, visible: input.visible };
    const changed = (Object.keys(values) as (keyof typeof values)[]).filter(key => JSON.stringify(before[key]) !== JSON.stringify(values[key]));
    if (!changed.length) return before;
    // Showing or hiding alone keeps the ingest's wording live; any wording change marks the entry as edited.
    const wordingChanged = changed.some(key => key !== "visible");
    const [updated] = await tx.update(devDiaryEntries).set({
      ...values,
      updatedAt: now,
      ...(wordingChanged && { editedAt: now, editedByName: account.fullName }),
    }).where(eq(devDiaryEntries.id, id)).returning();
    await audit(res, "dev_diary.updated", { type: "dev_diary", id, label: updated.title }, {
      changed,
      ...(changed.includes("title") && { previousTitle: before.title }),
      ...(changed.includes("visible") && { visible: updated.visible }),
    }, tx);
    return updated;
  });
  if (!row) { res.status(404).json(missing); return; }
  res.json(toManagedEntry(row));
});

// Only entries added by hand can be deleted. Ticket and development entries are hidden instead,
// so the backfill and the hourly ingest never bring them back.
router.delete("/manage/dev-diaries/:id", writeGuard, requireAccount, requireAnnouncementManager, async (req, res) => {
  const id = parseId(req.params.id);
  if (id === undefined) { res.status(404).json(missing); return; }
  const result = await db.transaction(async tx => {
    const [row] = await tx.select({ id: devDiaryEntries.id, source: devDiaryEntries.source, title: devDiaryEntries.title })
      .from(devDiaryEntries).where(eq(devDiaryEntries.id, id)).for("update");
    if (!row) return "missing" as const;
    if (row.source !== "manual") return "locked" as const;
    await tx.delete(devDiaryEntries).where(and(eq(devDiaryEntries.id, id), eq(devDiaryEntries.source, "manual")));
    await audit(res, "dev_diary.deleted", { type: "dev_diary", id, label: row.title }, undefined, tx);
    return "deleted" as const;
  });
  if (result === "missing") { res.status(404).json(missing); return; }
  if (result === "locked") { res.status(409).json({ error: "Entries from tickets and development work can be hidden but not deleted." }); return; }
  res.sendStatus(204);
});

/* Keyed ingest for the hourly development check: no staff session, no cookies.
   Off until DEV_DIARY_INGEST_KEY (32+ characters) is set. Idempotent on sourceKey. */
const ingestLimiter = rateLimit({ windowMs: 60_000, limit: 30, message: { error: "Too many requests. Try again in a minute." }, standardHeaders: "draft-8", legacyHeaders: false });
router.post("/integration/dev-diaries", ingestLimiter, async (req, res) => {
  res.set("Cache-Control", "no-store");
  const keys = configuredIngestKeys();
  if (!keys.length) { res.status(503).json({ error: "The dev diary ingest is not configured." }); return; }
  if (!bearerMatches(req.headers.authorization, keys)) {
    res.status(401).set("WWW-Authenticate", "Bearer").json({ error: "A valid ingest key is required." });
    return;
  }
  const parsed = IngestDevDiariesBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Send { entries: [...] } with 1 to 100 entries in the documented shape." }); return; }
  const raw = (req.body as { entries: Record<string, unknown>[] }).entries;
  const items: IngestItem[] = [];
  const seen = new Set<string>();
  for (const [index, entry] of parsed.data.entries.entries()) {
    const result = diaryValues(raw[index], entry);
    if ("error" in result) { res.status(400).json({ error: `Entry ${index + 1} (${entry.sourceKey}): ${result.error}` }); return; }
    if (seen.has(entry.sourceKey)) { res.status(400).json({ error: `Entry ${index + 1}: ${entry.sourceKey} is sent twice.` }); return; }
    seen.add(entry.sourceKey);
    items.push({ ...result.values, sourceKey: entry.sourceKey, source: entry.source, visible: entry.visible });
  }
  const counts = await upsertEntries(items, { refresh: true });
  if (counts.created || counts.updated) {
    await writeAudit({ actorName: "Hourly development check", action: "dev_diary.ingested", target: { type: "dev_diary", label: "Max Dev Diaries" }, details: { ...counts } });
  }
  res.json(counts);
});

export default router;
