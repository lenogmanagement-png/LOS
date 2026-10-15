import type { RequestHandler } from "express";
import { getAuth } from "@clerk/express";
import { db, accounts } from "@workspace/db";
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
  await recordLoginSession(req, account.id);
  res.locals.account = account;
  next();
};
// System Admins and superadmins manage home page announcements.
export const canManageAnnouncements = (role: string) => role === "superadmin" || role === "sysadmin";
export const requireAnnouncementManager: RequestHandler = (_req, res, next) => {
  if (!canManageAnnouncements(res.locals.account.role)) { res.status(403).json({ error: "System Admin access required." }); return; }
  next();
};
export const requireAdmin: RequestHandler = (_req, res, next) => {
  if (res.locals.account.role !== "superadmin") { res.status(403).json({ error: "Superadmin access required." }); return; }
  next();
};
