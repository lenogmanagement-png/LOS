import { Router } from "express";
import { clerkClient } from "@clerk/express";
import { rateLimit } from "express-rate-limit";
import { db, accounts, signInAttempts } from "@workspace/db";
import { and, eq, isNull, sql } from "drizzle-orm";
import { SignInWithPasswordBody } from "@workspace/api-zod";
import { writeGuard } from "../middlewares/auth";

const router = Router();
const MAX_FAILURES = 5;
const WINDOW_MS = 15 * 60 * 1000;
const TOO_MANY = "Too many failed sign-in attempts. Please try again in 15 minutes.";

// Lenog checks passwords here and signs people in with a one-time Clerk sign-in token, so Clerk never asks for
// an emailed device-verification code. That also bypasses Clerk's own attempt protection, hence these limits.
const networkLimiter = rateLimit({
  windowMs: WINDOW_MS, limit: 30, standardHeaders: "draft-8", legacyHeaders: false,
  message: { error: "Too many sign-in attempts from this network. Please try again in 15 minutes." },
});

const isLocked = async (email: string) => {
  const [row] = await db.select({ lockedUntil: signInAttempts.lockedUntil }).from(signInAttempts).where(eq(signInAttempts.email, email));
  return !!row?.lockedUntil && row.lockedUntil > new Date();
};

async function recordFailure(email: string) {
  await db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`sign-in:${email}`}))`);
    const now = new Date();
    const [row] = await tx.select().from(signInAttempts).where(eq(signInAttempts.email, email));
    const fresh = !row || now.getTime() - row.windowStartedAt.getTime() > WINDOW_MS;
    const failures = fresh ? 1 : row.failures + 1;
    const values = {
      failures,
      windowStartedAt: fresh ? now : row.windowStartedAt,
      lockedUntil: failures >= MAX_FAILURES ? new Date(now.getTime() + WINDOW_MS) : null,
    };
    await tx.insert(signInAttempts).values({ email, ...values }).onConflictDoUpdate({ target: signInAttempts.email, set: values });
  });
}

// The body holds a password: never log it, or the ticket returned.
router.post("/auth/password-sign-in", writeGuard, networkLimiter, async (req, res) => {
  res.set("Cache-Control", "no-store");
  const parsed = SignInWithPasswordBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Enter your work email and password." }); return; }
  const email = parsed.data.email.trim().toLowerCase();
  if (await isLocked(email)) { res.status(429).json({ error: TOO_MANY }); return; }

  const { data: [user] } = await clerkClient.users.getUserList({ emailAddress: [email], limit: 1 });
  const result = !user ? "wrong" : await clerkClient.users.verifyPassword({ userId: user.id, password: parsed.data.password }).then(
    () => "verified" as const,
    (error: any) => {
      // Clerk throttles a user after 4 wrong passwords (429), refusing even the right one until it eases off.
      if (error?.status === 429) return "throttled" as const;
      // Other 4xx: wrong password or none set. Anything else is a Clerk outage and must not count as a failure.
      if (error?.status >= 400 && error?.status < 500) return "wrong" as const;
      throw error;
    },
  );
  if (result === "throttled") { res.status(429).json({ error: TOO_MANY }); return; }
  if (result === "wrong") {
    await recordFailure(email);
    res.status(401).json({ error: "Incorrect work email or password." }); return;
  }
  await db.delete(signInAttempts).where(eq(signInAttempts.email, email));

  if (user.banned || user.locked) { res.status(403).json({ error: "This account can't sign in. Contact your superadmin." }); return; }
  const [account] = await db.select({ id: accounts.id }).from(accounts).where(and(eq(accounts.id, user.id), isNull(accounts.deletedAt)));
  if (!account) { res.status(403).json({ error: "Your account has not been registered by the superadmin." }); return; }

  const { token } = await clerkClient.signInTokens.createSignInToken({ userId: user.id, expiresInSeconds: 60 });
  res.json({ ticket: token });
});

export default router;
