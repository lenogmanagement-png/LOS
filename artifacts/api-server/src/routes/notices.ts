import { Router } from "express";
import { desc, eq } from "drizzle-orm";
import { db, notices } from "@workspace/db";
import { CreateNoticeBody, DeleteNoticeParams, UpdateNoticeParams } from "@workspace/api-zod";
import { audit } from "../lib/audit";
import { requireAccount, requireAnnouncementManager, writeGuard } from "../middlewares/auth";

const router = Router();
const invalidNotice = { error: "Enter a title of up to 120 characters and content of up to 2,000 characters." };
const missingNotice = { error: "Notice not found." };

function parseNotice(body: unknown) {
  const parsed = CreateNoticeBody.safeParse(body);
  if (!parsed.success) return;
  const title = parsed.data.title.trim();
  const content = parsed.data.content.trim();
  if (!title || !content) return;
  return { title, content };
}

router.get("/notices", requireAccount, async (_req, res) => {
  const rows = await db.select().from(notices).orderBy(desc(notices.id));
  res.set("Cache-Control", "no-store").json(rows);
});

router.post("/manage/notices", writeGuard, requireAccount, requireAnnouncementManager, async (req, res) => {
  const values = parseNotice(req.body);
  if (!values) { res.status(400).json(invalidNotice); return; }
  const notice = await db.transaction(async tx => {
    const [row] = await tx.insert(notices).values(values).returning();
    await audit(res, "notice.created", { type: "notice", id: row.id, label: row.title }, undefined, tx);
    return row;
  });
  res.status(201).json(notice);
});

router.put("/manage/notices/:id", writeGuard, requireAccount, requireAnnouncementManager, async (req, res) => {
  const params = UpdateNoticeParams.safeParse(req.params);
  if (!params.success) { res.status(404).json(missingNotice); return; }
  const values = parseNotice(req.body);
  if (!values) { res.status(400).json(invalidNotice); return; }
  const notice = await db.transaction(async tx => {
    const [row] = await tx.update(notices).set(values).where(eq(notices.id, params.data.id)).returning();
    if (row) await audit(res, "notice.updated", { type: "notice", id: row.id, label: row.title }, undefined, tx);
    return row;
  });
  if (!notice) { res.status(404).json(missingNotice); return; }
  res.json(notice);
});

router.delete("/manage/notices/:id", writeGuard, requireAccount, requireAnnouncementManager, async (req, res) => {
  const params = DeleteNoticeParams.safeParse(req.params);
  if (!params.success) { res.status(404).json(missingNotice); return; }
  const notice = await db.transaction(async tx => {
    const [row] = await tx.delete(notices).where(eq(notices.id, params.data.id)).returning();
    if (row) await audit(res, "notice.deleted", { type: "notice", id: row.id, label: row.title }, undefined, tx);
    return row;
  });
  if (!notice) { res.status(404).json(missingNotice); return; }
  res.sendStatus(204);
});

export default router;
