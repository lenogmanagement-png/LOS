import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { requireAccount } from "../middlewares/auth";
import { diagnoseHidden, tmsTasksService } from "../lib/tms-tasks";

// The signed-in person's open TMS tasks for the home page card. See lib/tms-tasks.ts.
const router = Router();
const limiter = rateLimit({ windowMs: 60_000, limit: 30, keyGenerator: (_req, res) => res.locals.account.id, message: { error: "Too many requests. Try again in a minute." }, standardHeaders: "draft-8", legacyHeaders: false });

router.get("/account/tms-tasks", requireAccount, limiter, async (req, res) => {
  res.set({ "Cache-Control": "no-store", Pragma: "no-cache" });
  const account = res.locals.account;
  const result = await tmsTasksService.get({ id: account.id, email: account.email }, { refresh: req.query.refresh === "1" });
  if (result.state === "unavailable") req.log.warn({ accountId: account.id }, "TMS tasks unavailable");
  // Superadmins see why the card is hidden, so setup problems can be fixed without guessing.
  if (result.state === "hidden" && account.role === "superadmin") {
    res.json({ ...result, ...(await diagnoseHidden(account.id)) });
    return;
  }
  res.json(result);
});

export default router;
