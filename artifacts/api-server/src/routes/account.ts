import { Router } from "express";
import { clerkClient, getAuth } from "@clerk/express";
import { rateLimit } from "express-rate-limit";
import { ChangePasswordBody } from "@workspace/api-zod";
import { requireAccount, writeGuard } from "../middlewares/auth";
import { audit } from "../lib/audit";

const router = Router();
const TOO_MANY = "Too many attempts. Please try again in 15 minutes.";

// Keyed by account: the route needs a signed-in user, so this caps guessing from a stolen session.
const passwordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: "draft-8", legacyHeaders: false,
  keyGenerator: (_req, res) => res.locals.account.id,
  message: { error: TOO_MANY },
});

// The body holds passwords: never log it.
router.post("/account/password", writeGuard, requireAccount, passwordLimiter, async (req, res) => {
  const parsed = ChangePasswordBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Enter your current password and a new password of at least 12 characters." }); return;
  }
  const { currentPassword, newPassword } = parsed.data;
  if (currentPassword === newPassword) {
    res.status(400).json({ error: "Choose a new password that is different from your current one." }); return;
  }
  const userId: string = res.locals.account.id;

  const check = await clerkClient.users.verifyPassword({ userId, password: currentPassword }).then(
    () => "verified" as const,
    (error: any) => {
      // Clerk throttles a user after repeated wrong passwords (429).
      if (error?.status === 429) return "throttled" as const;
      if (error?.status >= 400 && error?.status < 500) return "wrong" as const;
      throw error;
    },
  );
  if (check === "throttled") { res.status(429).json({ error: TOO_MANY }); return; }
  if (check === "wrong") { res.status(400).json({ error: "Your current password is incorrect." }); return; }

  try {
    await clerkClient.users.updateUser(userId, { password: newPassword });
  } catch (error: any) {
    if (error?.status >= 400 && error?.status < 500) {
      res.status(400).json({ error: error.errors?.[0]?.longMessage ?? "This password can't be used. Choose a stronger password that hasn't appeared in a data breach." });
      return;
    }
    throw error;
  }

  // End every other session, keeping the one that made the change.
  const { sessionId } = getAuth(req);
  const { data: sessions } = await clerkClient.sessions.getSessionList({ userId, status: "active", limit: 100 });
  await Promise.all(sessions.filter(session => session.id !== sessionId).map(session => clerkClient.sessions.revokeSession(session.id)));

  req.log.info("Password changed by its owner");
  await audit(res, "account.password_changed", { type: "user", id: userId, label: res.locals.account.fullName });
  res.json({ message: "Password changed. You've been signed out on your other devices." });
});

export default router;
