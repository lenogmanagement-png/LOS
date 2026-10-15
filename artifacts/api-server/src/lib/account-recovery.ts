import { randomBytes } from "node:crypto";
import { clerkClient } from "@clerk/express";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db, accounts, auditLog, oidcCodes, resetRequests, signInAttempts, signInTickets } from "@workspace/db";
import { matchesHash, sha256 } from "./sso";

export class RecoveryError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
const fail = (status: number, message: string): never => { throw new RecoveryError(status, message); };
const lock = sql`select pg_advisory_xact_lock(hashtext('lenog:roles'))`;
type Account = typeof accounts.$inferSelect;
const identity = async (account: Account) => {
  const user = await clerkClient.users.getUser(account.id);
  if (user.id !== account.id || !user.emailAddresses.some(email => email.emailAddress.toLowerCase() === account.email.toLowerCase())) {
    fail(409, "The authentication identity does not match this account. Operator review is required; no identity was replaced.");
  }
  if (user.banned || user.locked) fail(409, "This authentication account is blocked. Operator review is required.");
};
export async function revokeAccountSessions(accountId: string) {
  // Collect every page before revoking; deleting while incrementing offsets would skip sessions.
  const ids: string[] = [];
  for (let offset = 0; ; offset += 100) {
    const page = await clerkClient.sessions.getSessionList({ userId: accountId, status: "active", limit: 100, offset });
    ids.push(...page.data.map(session => session.id));
    if (page.data.length < 100 || offset + page.data.length >= page.totalCount) break;
  }
  for (const id of ids) await clerkClient.sessions.revokeSession(id);
}

async function revokeOutstandingTickets(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], accountId: string) {
  const tickets = await tx.select().from(signInTickets).where(eq(signInTickets.accountId, accountId));
  for (const ticket of tickets) {
    if (ticket.expiresAt <= new Date()) continue;
    try { await clerkClient.signInTokens.revokeSignInToken(ticket.id); }
    catch (error: any) {
      // Clerk cannot revoke a ticket after redemption. It is already unusable;
      // the session it created is revoked separately below. Ignore only this
      // observed provider state, never a general validation/outage response.
      const consumed = error?.status === 400 && Array.isArray(error.errors) && error.errors.length > 0 &&
        error.errors.every((entry: { code?: string }) => entry.code === "sign_in_token_cannot_be_revoked_code");
      if (error?.status !== 404 && !consumed) throw error;
    }
  }
  await tx.delete(signInTickets).where(eq(signInTickets.accountId, accountId));
}


// Production starts closed. Operators record when ALL legacy workers stopped;
// their untracked 60-second tickets must expire before enabling initiation.
// Rollback disables initiation only: completion and all access checks stay on.
export function assertRecoveryInitiationEnabled(now = Date.now()) {
  const enabled = process.env.LOS_ACCOUNT_RECOVERY_INITIATION_ENABLED;
  if (enabled !== "true") {
    fail(503, "New account recovery requests are temporarily disabled. Existing password changes can still be completed.");
  }
  if (process.env.NODE_ENV === "production" || process.env.CLERK_SECRET_KEY?.startsWith("sk_live_")) {
    const drainedAt = process.env.LOS_ACCOUNT_RECOVERY_LEGACY_DRAINED_AT;
    const parsed = drainedAt && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(drainedAt) ? Date.parse(drainedAt) : NaN;
    const canonical = drainedAt?.length === 20 ? drainedAt.replace(/Z$/, ".000Z") : drainedAt;
    if (!Number.isFinite(parsed) || new Date(Number(parsed)).toISOString() !== canonical || now < Number(parsed) + 65_000) {
      fail(503, "Recovery is waiting for the verified legacy sign-in ticket drain window.");
    }
  }
}

export async function issueAccountRecovery(actorId: string, targetId: string, mode: "reset" | "reactivate", actorAuthVersion: number, requestId?: number) {
  return db.transaction(async tx => {
    await tx.execute(lock);
    const [actor] = await tx.select().from(accounts).where(eq(accounts.id, actorId));
    if (!actor || actor.deletedAt || actor.passwordResetRequired || actor.authVersion !== actorAuthVersion || actor.role !== "superadmin") fail(403, "Superadmin access required.");
    assertRecoveryInitiationEnabled();
    const [target] = await tx.select().from(accounts).where(eq(accounts.id, targetId));
    if (!target) fail(404, "User not found.");
    if (mode === "reactivate" ? !target.deletedAt : !!target.deletedAt) {
      fail(409, mode === "reactivate" ? "This account is already active. Use Reset password instead." : "This account is deleted. Reactivate its original account instead.");
    }
    if (requestId !== undefined) {
      const [request] = await tx.select().from(resetRequests).where(eq(resetRequests.id, requestId)).for("update");
      if (!request || request.email !== target.email || request.status !== "pending") fail(409, "This password-reset request has already been handled or no longer matches the account.");
    }
    await identity(target);
    await revokeOutstandingTickets(tx, target.id);
    await revokeAccountSessions(target.id);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 30 * 60_000);
    const temporaryPassword = randomBytes(24).toString("base64url");
    await tx.update(accounts).set({
      ...(mode === "reactivate" && { deletedAt: null, deletedBy: null }),
      passwordResetRequired: true, temporaryPasswordHash: sha256(temporaryPassword), temporaryPasswordExpiresAt: expiresAt,
      resetChallengeHash: null, resetChallengeExpiresAt: null, passwordResetBy: actor.id,
      sessionsInvalidBefore: now, authVersion: sql`${accounts.authVersion} + 1`,
    }).where(eq(accounts.id, target.id));
    await tx.delete(oidcCodes).where(eq(oidcCodes.accountId, target.id));
    await tx.delete(signInAttempts).where(eq(signInAttempts.email, target.email));
    const details = { email: target.email, role: target.role, expiresAt: expiresAt.toISOString(), method: "temporary_password", ...(target.deletedAt && { previousDeletedAt: target.deletedAt.toISOString() }) };
    await tx.insert(auditLog).values({
      actorId: actor.id, actorName: actor.fullName, actorEmail: actor.email,
      action: mode === "reactivate" ? "user.reactivated" : "account.password_reset_initiated",
      targetType: "user", targetId: target.id, targetLabel: target.fullName, details, createdAt: now,
    });
    if (requestId !== undefined) {
      await tx.update(resetRequests).set({ status: "resolved", resolvedBy: actor.id, resolvedAt: now }).where(eq(resetRequests.id, requestId));
      await tx.insert(auditLog).values({ actorId: actor.id, actorName: actor.fullName, actorEmail: actor.email, action: "reset_request.approved", targetType: "reset_request", targetId: String(requestId), targetLabel: target.email, details: { accountId: target.id }, createdAt: now });
    }
    return { temporaryPassword, expiresAt: expiresAt.toISOString(), message: mode === "reactivate"
      ? "Original account reactivated with its existing role and permissions. Share the temporary password through a trusted channel. A new password is required before access."
      : "Existing sessions have been invalidated. Share the temporary password through a trusted channel. A new password is required before access." };
  });
}

export async function exchangeTemporaryPassword(email: string, password: string) {
  return db.transaction(async tx => {
    await tx.execute(lock);
    const [account] = await tx.select().from(accounts).where(and(eq(accounts.email, email), isNull(accounts.deletedAt)));
    if (!account?.passwordResetRequired || !account.temporaryPasswordHash || account.resetChallengeHash ||
        !account.temporaryPasswordExpiresAt || account.temporaryPasswordExpiresAt <= new Date() ||
        !matchesHash(password, account.temporaryPasswordHash)) return undefined;
    const resetToken = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + 5 * 60_000);
    await tx.update(accounts).set({ resetChallengeHash: sha256(resetToken), resetChallengeExpiresAt: expiresAt }).where(eq(accounts.id, account.id));
    await tx.insert(auditLog).values({ actorId: account.id, actorName: account.fullName, actorEmail: account.email,
      action: "account.password_reset_verified", targetType: "user", targetId: account.id, targetLabel: account.fullName, details: { requestedBy: account.passwordResetBy } });
    return { passwordResetRequired: true as const, resetToken, expiresAt: expiresAt.toISOString() };
  });
}

export async function completeAccountRecovery(resetToken: string, newPassword: string) {
  return db.transaction(async tx => {
    await tx.execute(lock);
    const [account] = await tx.select().from(accounts).where(and(eq(accounts.resetChallengeHash, sha256(resetToken)), isNull(accounts.deletedAt)));
    if (!account?.passwordResetRequired || !account.resetChallengeExpiresAt || account.resetChallengeExpiresAt <= new Date()) fail(400, "This password reset has expired or has already been used. Ask your superadmin for a new temporary password.");
    if (account.temporaryPasswordHash && matchesHash(newPassword, account.temporaryPasswordHash)) fail(400, "Choose a password different from the temporary password.");
    await identity(account);
    try { await clerkClient.users.updateUser(account.id, { password: newPassword, signOutOfOtherSessions: true }); }
    catch (error: any) {
      if (error?.status >= 400 && error?.status < 500) fail(400, "This password could not be accepted. Choose a strong, uncompromised password and try again.");
      throw error;
    }
    await revokeOutstandingTickets(tx, account.id);
    await revokeAccountSessions(account.id);
    await tx.update(accounts).set({ passwordResetRequired: false, temporaryPasswordHash: null, temporaryPasswordExpiresAt: null,
      resetChallengeHash: null, resetChallengeExpiresAt: null, passwordResetBy: null, sessionsInvalidBefore: new Date(), authVersion: sql`${accounts.authVersion} + 1`,
    }).where(eq(accounts.id, account.id));
    await tx.delete(oidcCodes).where(eq(oidcCodes.accountId, account.id));
    await tx.delete(signInAttempts).where(eq(signInAttempts.email, account.email));
    await tx.insert(auditLog).values({ actorId: account.id, actorName: account.fullName, actorEmail: account.email,
      action: "account.password_reset_completed", targetType: "user", targetId: account.id, targetLabel: account.fullName, details: { requestedBy: account.passwordResetBy } });
    return { message: "Password changed. All previous sessions have been invalidated. Sign in with your new password." };
  });
}
