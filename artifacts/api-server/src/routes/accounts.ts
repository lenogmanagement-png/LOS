import { Router } from "express";
import { clerkClient } from "@clerk/express";
import { rateLimit } from "express-rate-limit";
import { db, accounts, auditLog, resetRequests, departments } from "@workspace/db";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { CreateUserBody, RequestPasswordResetBody, ResolveResetRequestBody, SetUserRoleBody } from "@workspace/api-zod";
import { requireAccount, requireAdmin, writeGuard } from "../middlewares/auth";
import { titleCase } from "../lib/text";
import { audit } from "../lib/audit";
import { accountProfile, accountProfileColumns } from "../lib/account-profile";
import { issueAccountRecovery, RecoveryError } from "../lib/account-recovery";

const router = Router();
router.get("/me", requireAccount, (_req, res) => { res.json(accountProfile(res.locals.account)); });
router.get("/users", requireAccount, requireAdmin, async (_req, res) => {
  res.json(await db.select(accountProfileColumns).from(accounts).where(isNull(accounts.deletedAt)).orderBy(desc(accounts.createdAt)));
});
router.post("/users", writeGuard, requireAccount, requireAdmin, async (req, res) => {
  const parsed = CreateUserBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Enter a valid work email, full name, and a password of at least 12 characters." }); return; }
  const departmentId = parsed.data.departmentId ?? null;
  if (departmentId !== null) {
    const [department] = await db.select({ id: departments.id }).from(departments).where(eq(departments.id, departmentId));
    if (!department) { res.status(400).json({ error: "Choose a department from the current list." }); return; }
  }
  const email = parsed.data.email.trim().toLowerCase();
  const fullName = titleCase(parsed.data.fullName);
  const [existing] = await db.select().from(accounts).where(eq(accounts.email, email));
  if (existing) {
    res.status(409).json(existing.deletedAt
      ? { error: "This email belongs to a deleted account. Reactivate the original account to preserve its identity and permissions.", code: "account_deleted", account: accountProfile(existing) }
      : { error: "This work email is already registered. Use Reset password for the existing user.", code: "account_exists" }); return;
  }
  const { data: providerAccounts } = await clerkClient.users.getUserList({ emailAddress: [email], limit: 1 });
  if (providerAccounts.length) { res.status(409).json({ error: "This email is already registered with the authentication provider but has no matching portal account. Operator review is required; do not create a replacement identity.", code: "identity_conflict" }); return; }
  let user;
  try {
    user = await clerkClient.users.createUser({
      emailAddress: [email], password: parsed.data.password,
      firstName: fullName.split(" ")[0], lastName: fullName.split(" ").slice(1).join(" "),
      skipLegalChecks: true,
    });
  } catch {
    res.status(400).json({ error: "Account creation failed. The email may already exist or the password may not meet security requirements. Use a unique, strong password." }); return;
  }
  try {
    const [account] = await db.insert(accounts).values({ id: user.id, email, fullName, departmentId, loginHistoryCheckedAt: new Date(), role: "user" }).returning();
    await audit(res, "user.created", { type: "user", id: account.id, label: account.fullName }, { email: account.email, role: account.role, departmentId: account.departmentId });
    res.json(accountProfile(account));
  } catch (error) {
    await clerkClient.users.deleteUser(user.id);
    throw error;
  }
});
router.put("/users/:id/role", writeGuard, requireAccount, requireAdmin, async (req, res) => {
  const parsed = SetUserRoleBody.safeParse(req.body);
  if (!parsed.success || (parsed.data.role === undefined && parsed.data.announcer === undefined && parsed.data.roles === undefined)) { res.status(400).json({ error: "Select at least one role." }); return; }
  const { role, announcer, roles } = parsed.data;
  if (roles && (role !== undefined || announcer !== undefined || new Set(roles).size !== roles.length)) { res.status(400).json({ error: "Send a unique list of roles without separate role or announcer fields." }); return; }
  let failure: { code: number; error: string } | undefined;
  let updated: typeof accounts.$inferSelect | undefined;
  let previousRole: string | undefined;
  let previousAnnouncer: boolean | undefined;
  await db.transaction(async tx => {
    // One role change at a time, so two superadmins demoting each other can't leave Lenog without one.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('lenog:roles'))`);
    // Recheck the actor after taking the same lock used by deletion.
    const [actor] = await tx.select().from(accounts).where(eq(accounts.id, res.locals.account.id));
    if (!actor || actor.deletedAt || actor.passwordResetRequired || actor.authVersion !== res.locals.account.authVersion || actor.role !== "superadmin") { failure = { code: 403, error: "Superadmin access required." }; return; }
    const [target] = await tx.select().from(accounts).where(and(eq(accounts.id, String(req.params.id)), isNull(accounts.deletedAt)));
    if (!target) { failure = { code: 404, error: "User not found." }; return; }
    previousRole = target.role;
    previousAnnouncer = target.announcer;
    const nextRole = roles ? (roles.includes("superadmin") ? "superadmin" : roles.includes("sysadmin") ? "sysadmin" : "user") : role ?? target.role;
    const nextAnnouncer = roles ? roles.includes("announcer") : announcer ?? target.announcer;
    // Preserve the old single-role API while keeping explicit selections consistent.
    const nextRoles = roles ?? (target.roles ? [
      ...(role !== undefined
        ? [role, ...target.roles.filter(value => value === "general_info_admin" || value === "hr_admin")]
        : target.roles.filter(value => value !== "announcer")),
      ...(nextAnnouncer ? ["announcer" as const] : []),
    ] : null);
    if (nextRole !== target.role && target.role === "superadmin") {
      const [{ superadmins }] = await tx.select({ superadmins: sql<number>`count(*)::int` }).from(accounts).where(and(eq(accounts.role, "superadmin"), isNull(accounts.deletedAt)));
      if (superadmins <= 1) { failure = { code: 409, error: "Lenog needs at least one superadmin. Make someone else a superadmin first." }; return; }
    }
    [updated] = await tx.update(accounts).set({ role: nextRole, announcer: nextAnnouncer, roles: nextRoles?.length === 0 ? ["user"] : nextRoles }).where(eq(accounts.id, target.id)).returning();
    if (roles) {
      const previousRoles = target.roles ?? [target.role, ...(target.announcer ? ["announcer"] : [])];
      if (JSON.stringify([...previousRoles].sort()) !== JSON.stringify([...roles].sort())) {
        await audit(res, "user.roles_changed", { type: "user", id: updated.id, label: updated.fullName }, { email: updated.email, from: previousRoles, to: roles }, tx);
      }
    }
    if (previousAnnouncer !== updated.announcer) {
      await audit(res, "user.announcer_changed", { type: "user", id: updated.id, label: updated.fullName }, { email: updated.email, enabled: updated.announcer }, tx);
    }
  });
  if (failure) { res.status(failure.code).json({ error: failure.error }); return; }
  if (updated && previousRole !== updated.role) {
    req.log.info({ role }, "User role changed");
    await audit(res, "user.role_changed", { type: "user", id: updated.id, label: updated.fullName }, { email: updated.email, from: previousRole, to: updated.role });
  }
  res.json(accountProfile(updated!));
});
// Soft deletion and its audit event commit together. No Clerk user or history is removed.
router.delete("/users/:id", writeGuard, requireAccount, requireAdmin, async (req, res) => {
  let failure: { code: number; error: string } | undefined;
  await db.transaction(async tx => {
    // Serialize deletions with role changes, including actor revalidation after waiting.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('lenog:roles'))`);
    const [actor] = await tx.select().from(accounts).where(eq(accounts.id, res.locals.account.id));
    if (!actor || actor.deletedAt || actor.passwordResetRequired || actor.authVersion !== res.locals.account.authVersion || actor.role !== "superadmin") { failure = { code: 403, error: "Superadmin access required." }; return; }
    const targetId = String(req.params.id);
    if (actor.id === targetId) { failure = { code: 409, error: "You cannot delete your own account." }; return; }
    const [target] = await tx.select().from(accounts).where(and(eq(accounts.id, targetId), isNull(accounts.deletedAt)));
    if (!target) { failure = { code: 404, error: "Active user not found." }; return; }
    if (target.role === "superadmin") {
      const [{ superadmins }] = await tx.select({ superadmins: sql<number>`count(*)::int` }).from(accounts)
        .where(and(eq(accounts.role, "superadmin"), isNull(accounts.deletedAt)));
      if (superadmins <= 1) { failure = { code: 409, error: "The last active superadmin cannot be deleted." }; return; }
    }
    const deletedAt = new Date();
    await tx.update(accounts).set({ deletedAt, deletedBy: actor.id, temporaryPasswordHash: null, temporaryPasswordExpiresAt: null, resetChallengeHash: null, resetChallengeExpiresAt: null, authVersion: sql`${accounts.authVersion} + 1` }).where(eq(accounts.id, target.id));
    // Unlike best-effort audit writes, a failed deletion audit rolls back the tombstone.
    await tx.insert(auditLog).values({
      actorId: actor.id, actorName: actor.fullName, actorEmail: actor.email,
      action: "user.deleted", targetType: "user", targetId: target.id, targetLabel: target.fullName,
      createdAt: deletedAt,
      details: { email: target.email, role: target.role, deletedAt: deletedAt.toISOString(), deletionType: "soft" },
    });
  });
  if (failure) { res.status(failure.code).json({ error: failure.error }); return; }
  res.set("Cache-Control", "no-store").json({ message: "User deleted. Portal access has been disabled and historical records preserved." });
});
router.post("/reset-requests", writeGuard, rateLimit({
  windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: "draft-8", legacyHeaders: false,
  message: { error: "Too many reset requests. Please try again in 15 minutes." },
}), async (req, res) => {
  const parsed = RequestPasswordResetBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Enter a valid work email." }); return; }
  const email = parsed.data.email.trim().toLowerCase();
  // Same response whether or not the email is registered, so the form can't be used to discover accounts.
  await db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${email}))`);
    const existing = await tx.select().from(resetRequests).where(and(eq(resetRequests.email, email), eq(resetRequests.status, "pending")));
    if (!existing.length) await tx.insert(resetRequests).values({ email, fullName: "" });
  });
  res.json({ message: "Your password-reset request has been submitted to the superadmin for review." });
});
router.get("/reset-requests", requireAccount, requireAdmin, async (_req, res) => {
  // The name shown is the registered account's, or empty when the email has no account.
  res.json(await db.select({
    id: resetRequests.id, email: resetRequests.email, fullName: sql<string>`coalesce(${accounts.fullName}, '')`,
    status: resetRequests.status, createdAt: resetRequests.createdAt, resolvedBy: resetRequests.resolvedBy, resolvedAt: resetRequests.resolvedAt,
  }).from(resetRequests).leftJoin(accounts, eq(accounts.email, resetRequests.email)).orderBy(desc(resetRequests.createdAt)));
});
router.patch("/reset-requests/:id", writeGuard, requireAccount, requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const parsed = ResolveResetRequestBody.safeParse(req.body);
  if (!Number.isSafeInteger(id) || !parsed.success) {
    res.status(400).json({ error: "Choose approve or reject. Approved requests use a generated temporary password." }); return;
  }
  if (parsed.data.status === "resolved") {
    const [request] = await db.select().from(resetRequests).where(eq(resetRequests.id, id));
    const [account] = request ? await db.select().from(accounts).where(and(eq(accounts.email, request.email), isNull(accounts.deletedAt))) : [];
    if (!account) { res.status(400).json({ error: "No active registered account matches this request. Reactivate the original account or reject the request." }); return; }
    try { res.set("Cache-Control", "no-store").json(await issueAccountRecovery(res.locals.account.id, account.id, "reset", res.locals.account.authVersion, id)); }
    catch (error) {
      await audit(res, "account.recovery_failed", { type: "user", id: account.id, label: account.fullName }, { operation: "reset_request", status: error instanceof RecoveryError ? error.status : 503 });
      if (error instanceof RecoveryError) { res.status(error.status).json({ error: error.message }); return; }
      res.status(503).json({ error: "Password reset could not be prepared with the authentication provider. Please retry or contact the operator." });
    }
    return;
  }
  let handledEmail = "";
  let failure: { code: number; error: string } | undefined;
  await db.transaction(async tx => {
    const [request] = await tx.select().from(resetRequests).where(eq(resetRequests.id, id)).for("update");
    if (!request) { failure = { code: 404, error: "Request not found." }; return; }
    if (request.status !== "pending") { failure = { code: 409, error: "This request has already been handled." }; return; }
    handledEmail = request.email;
    await tx.update(resetRequests).set({ status: "rejected", resolvedBy: res.locals.account.id, resolvedAt: new Date() }).where(eq(resetRequests.id, id));
  });
  if (failure) { res.status(failure.code).json({ error: failure.error }); return; }
  await audit(res, "reset_request.rejected", { type: "reset_request", id, label: handledEmail });
  res.json({ message: "Request rejected." });
});
export default router;
