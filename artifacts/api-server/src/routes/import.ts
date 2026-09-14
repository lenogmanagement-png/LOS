import { Router } from "express";
import { db, systems } from "@workspace/db";
import { eq } from "drizzle-orm";
import { ImportUsersBody } from "@workspace/api-zod";
import { requireAccount, requireAdmin, writeGuard } from "../middlewares/auth";
import { importUsers } from "../lib/import-users";

const router = Router();

// The body carries password hashes: never log it or echo hashes back.
router.post("/admin/import-users", writeGuard, requireAccount, requireAdmin, async (req, res) => {
  const parsed = ImportUsersBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "This isn't a valid export. It needs a list of up to 1000 users, each with a valid email and full name." }); return;
  }
  const { users, grantSystemId } = parsed.data;
  if (grantSystemId !== undefined) {
    const [system] = await db.select({ id: systems.id }).from(systems).where(eq(systems.id, grantSystemId));
    if (!system) { res.status(400).json({ error: "The system to grant access to no longer exists. Refresh and try again." }); return; }
  }
  const results = await importUsers(users, grantSystemId, res.locals.account.id);
  const count = (outcome: string) => results.filter(result => result.outcome === outcome).length;
  req.log.info({ created: count("created"), existing: count("existing"), skipped: count("skipped"), failed: count("failed"), grantSystemId }, "Users imported");
  res.set("Cache-Control", "no-store").json({ results });
});

export default router;
