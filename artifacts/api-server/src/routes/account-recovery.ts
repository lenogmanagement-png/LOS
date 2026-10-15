import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { desc, isNotNull } from "drizzle-orm";
import { db, accounts } from "@workspace/db";
import { CompleteAccountRecoveryBody } from "@workspace/api-zod";
import { requireAccount, requireAdmin, writeGuard } from "../middlewares/auth";
import { accountProfileColumns } from "../lib/account-profile";
import { completeAccountRecovery, issueAccountRecovery, RecoveryError } from "../lib/account-recovery";
import { audit } from "../lib/audit";
const router = Router();
const adminLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 30, keyGenerator: (_req, res) => res.locals.account.id, standardHeaders: "draft-8", legacyHeaders: false });
router.get("/admin/deleted-users", requireAccount, requireAdmin, async (_req, res) => {
  res.set("Cache-Control", "no-store").json(await db.select({ ...accountProfileColumns, deletedAt: accounts.deletedAt }).from(accounts).where(isNotNull(accounts.deletedAt)).orderBy(desc(accounts.deletedAt)));
});
for (const [path, mode] of [["/users/:id/reactivate", "reactivate"], ["/users/:id/reset-password", "reset"]] as const) {
  router.post(path, writeGuard, requireAccount, requireAdmin, adminLimiter, async (req, res) => {
    res.set("Cache-Control", "no-store");
    try { res.json(await issueAccountRecovery(res.locals.account.id, String(req.params.id), mode, res.locals.account.authVersion)); }
    catch (error) {
      await audit(res, "account.recovery_failed", { type: "user", id: String(req.params.id), label: String(req.params.id) }, { operation: mode, status: error instanceof RecoveryError ? error.status : 503 });
      if (error instanceof RecoveryError) { res.status(error.status).json({ error: error.message }); return; }
      res.status(503).json({ error: "Account recovery could not be completed with the authentication provider. No replacement identity was created. Please retry or contact the operator." });
    }
  });
}
router.post("/auth/complete-password-reset", writeGuard, rateLimit({ windowMs: 15 * 60_000, limit: 30, standardHeaders: "draft-8", legacyHeaders: false }), async (req, res) => {
  res.set("Cache-Control", "no-store");
  const parsed = CompleteAccountRecoveryBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Provide a valid reset challenge and a new password of 12 to 128 characters." }); return; }
  try { res.json(await completeAccountRecovery(parsed.data.resetToken, parsed.data.newPassword)); }
  catch (error) {
    if (error instanceof RecoveryError) { res.status(error.status).json({ error: error.message }); return; }
    res.status(503).json({ error: "Password reset could not be completed. Retry before the challenge expires, or ask your superadmin for a new temporary password." });
  }
});
export default router;
