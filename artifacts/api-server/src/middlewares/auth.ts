import type { Request, RequestHandler } from "express";
import { getAuth } from "@clerk/express";
import { db, accounts, loginSessions } from "@workspace/db";
import { recordLoginSession } from "../lib/login-tracking";
import { eq } from "drizzle-orm";

export const writeGuard: RequestHandler = (req, res, next) => {
  if (req.headers["sec-fetch-site"] === "cross-site") {
    res.status(403).json({ error: "Cross-site requests are not allowed." });
    return;
  }
  next();
};
export const requireAccount: RequestHandler = async (req, res, next) => {
  const id = getAuth(req).userId;
  if (!id) { res.status(401).json({ error: "Please sign in." }); return; }
  const [account] = await db.select().from(accounts).where(eq(accounts.id, id));
  if (!account || account.deletedAt) { res.status(403).json({ error: "Your account has not been registered by the superadmin." }); return; }
  if (account.passwordResetRequired) { res.status(403).json({ error: "A password reset is required. Sign out and use the temporary password supplied by your superadmin.", code: "password_reset_required" }); return; }
  await recordLoginSession(req, account.id);
  if (!await isCurrentAccountSession(req, account)) { res.status(401).json({ error: "This session has expired. Please sign in again.", code: "session_expired" }); return; }
  res.locals.account = account;
  next();
};
// Existing administrator access is retained; Announcer is an additive permission.
export const canManageAnnouncements = (account?: { role: string; announcer?: boolean }) =>
  !!account && (account.role === "superadmin" || account.role === "sysadmin" || account.announcer === true);
export const requireAnnouncementManager: RequestHandler = (_req, res, next) => {
  if (!canManageAnnouncements(res.locals.account)) { res.status(403).json({ error: "Announcement management permission required." }); return; }
  next();
};
export const requireAdmin: RequestHandler = (_req, res, next) => {
  if (res.locals.account.role !== "superadmin") { res.status(403).json({ error: "Superadmin access required." }); return; }
  next();
};

// Check original session creation time, not the JWT's periodically refreshed iat.
export async function isCurrentAccountSession(req: Request, account: typeof accounts.$inferSelect) {
  if (!account.sessionsInvalidBefore) return true;
  const { sessionId } = getAuth(req);
  if (!sessionId) return false;
  const [session] = await db.select().from(loginSessions).where(eq(loginSessions.sessionId, sessionId));
  return !!session && session.accountId === account.id && session.signedInAt > account.sessionsInvalidBefore;
}
