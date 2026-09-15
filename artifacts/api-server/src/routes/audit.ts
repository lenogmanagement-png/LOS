import { Router } from "express";
import { db, auditLog } from "@workspace/db";
import { desc, lt } from "drizzle-orm";
import { ListAuditLogQueryParams } from "@workspace/api-zod";
import { requireAccount, requireAdmin } from "../middlewares/auth";

const router = Router();

// Newest first. `before` is the id of the last entry already shown, for "Load more".
router.get("/admin/audit-log", requireAccount, requireAdmin, async (req, res) => {
  const parsed = ListAuditLogQueryParams.safeParse(req.query);
  if (!parsed.success) { res.status(400).json({ error: "Invalid activity log page." }); return; }
  const limit = parsed.data.limit ?? 50;
  const rows = await db.select().from(auditLog)
    .where(parsed.data.before === undefined ? undefined : lt(auditLog.id, parsed.data.before))
    .orderBy(desc(auditLog.id))
    .limit(limit + 1);
  // Leave out empty fields rather than sending nulls.
  const entries = rows.slice(0, limit).map(row => Object.fromEntries(Object.entries(row).filter(([, value]) => value !== null)));
  res.set("Cache-Control", "no-store").json({
    entries,
    ...(rows.length > limit && { nextCursor: rows[limit - 1].id }),
  });
});

export default router;
