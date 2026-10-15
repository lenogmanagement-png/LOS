import { Router } from "express";
import { clerkClient } from "@clerk/express";
import { rateLimit } from "express-rate-limit";
import { db, accounts, auditLog, resetRequests } from "@workspace/db";
import { and, desc, eq, isNull, sql, TransactionRollbackError } from "drizzle-orm";
import { CreateUserBody, RequestPasswordResetBody, ResolveResetRequestBody, SetUserRoleBody } from "@workspace/api-zod";
import { requireAccount, requireAdmin, writeGuard } from "../middlewares/auth";
import { titleCase } from "../lib/text";
import { audit } from "../lib/audit";

const router = Router();
router.get("/me", requireAccount, (_req, res) => { res.json(res.locals.account); });
router.get("/users", requireAccount, requireAdmin, async (_req, res) => {
  res.json(await db.select().from(accounts).where(isNull(accounts.deletedAt)).orderBy(desc(accounts.createdAt)));
});
router.post("/users", writeGuard, requireAccount, requireAdmin, async (req, res) => {
  const parsed = CreateUserBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Enter a valid work email, full name, and a password of at least 12 characters." }); return; }
  const email = parsed.data.email.trim().toLowerCase();
  const fullName = titleCase(parsed.data.fullName);
  const existing = await db.select().from(accounts).where(eq(accounts.email, email));
  if (existing.length) { res.status(409).json({ error: "This work email is already registered." }); return; }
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
    const [account] = await db.insert(accounts).values({ id: user.id, email, fullName, loginHistoryCheckedAt: new Date(), role: "user" }).returning();
    await audit(res, "user.created", { type: "user", id: account.id, label: account.fullName }, { email: account.email, role: account.role });
    res.json(account);
  } catch (error) {
    await clerkClient.users.deleteUser(user.id);
    throw error;
  }
});
router.put("/users/:id/role", writeGuard, requireAccount, requireAdmin, async (req, res) => {
  const parsed = SetUserRoleBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Choose a role: user, System Admin or superadmin." }); return; }
  const { role } = parsed.data;
  let failure: { code: number; error: string } | undefined;
  let updated: typeof accounts.$inferSelect | undefined;
  let previousRole: string | undefined;
  await db.transaction(async tx => {
    // One role change at a time, so two superadmins demoting each other can't leave Lenog without one.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('lenog:roles'))`);
    // Recheck the actor after taking the same lock used by deletion.
    const [actor] = await tx.select().from(accounts).where(eq(accounts.id, res.locals.account.id));
    if (!actor || actor.deletedAt || actor.role !== "superadmin") { failure = { code: 403, error: "Superadmin access required." }; return; }
    const [target] = await tx.select().from(accounts).where(and(eq(accounts.id, String(req.params.id)), isNull(accounts.deletedAt)));
    if (!target) { failure = { code: 404, error: "User not found." }; return; }
    previousRole = target.role;
    if (target.role === role) { updated = target; return; }
    if (target.role === "superadmin") {
      const [{ superadmins }] = await tx.select({ superadmins: sql<number>`count(*)::int` }).from(accounts).where(and(eq(accounts.role, "superadmin"), isNull(accounts.deletedAt)));
      if (superadmins <= 1) { failure = { code: 409, error: "Lenog needs at least one superadmin. Make someone else a superadmin first." }; return; }
    }
    [updated] = await tx.update(accounts).set({ role }).where(eq(accounts.id, target.id)).returning();
  });
  if (failure) { res.status(failure.code).json({ error: failure.error }); return; }
  if (updated && previousRole !== updated.role) {
    req.log.info({ role }, "User role changed");
    await audit(res, "user.role_changed", { type: "user", id: updated.id, label: updated.fullName }, { email: updated.email, from: previousRole, to: updated.role });
  }
  res.json(updated);
});
// Soft deletion and its audit event commit together. No Clerk user or history is removed.
router.delete("/users/:id", writeGuard, requireAccount, requireAdmin, async (req, res) => {
  let failure: { code: number; error: string } | undefined;
  await db.transaction(async tx => {
    // Serialize deletions with role changes, including actor revalidation after waiting.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('lenog:roles'))`);
    const [actor] = await tx.select().from(accounts).where(eq(accounts.id, res.locals.account.id));
    if (!actor || actor.deletedAt || actor.role !== "superadmin") { failure = { code: 403, error: "Superadmin access required." }; return; }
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
    await tx.update(accounts).set({ deletedAt, deletedBy: actor.id }).where(eq(accounts.id, target.id));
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
  if (!Number.isSafeInteger(id) || !parsed.success || (parsed.data.status === "resolved" && !parsed.data.password)) {
    res.status(400).json({ error: "Choose an action and provide a new password of at least 12 characters when approving." }); return;
  }
  let failure: { code: number; error: string } | undefined;
  let handledEmail = "";
  try {
    await db.transaction(async tx => {
      const [request] = await tx.select().from(resetRequests).where(eq(resetRequests.id, id)).for("update");
      if (!request) { failure = { code: 404, error: "Request not found." }; return; }
      handledEmail = request.email;
      if (request.status !== "pending") { failure = { code: 409, error: "This request has already been handled." }; return; }
      const [account] = parsed.data.status === "resolved"
        ? await tx.select().from(accounts).where(and(eq(accounts.email, request.email), isNull(accounts.deletedAt))) : [];
      if (parsed.data.status === "resolved" && !account) {
        failure = { code: 400, error: "This work email is not registered. Reject the request instead." }; return;
      }
      // Record the resolution before touching Clerk, so a failed DB write can never leave
      // a changed password behind a request that still shows as pending.
      await tx.update(resetRequests).set({ status: parsed.data.status, resolvedBy: res.locals.account.id, resolvedAt: new Date() }).where(eq(resetRequests.id, id));
      if (account) {
        try {
          await clerkClient.users.updateUser(account.id, { password: parsed.data.password, signOutOfOtherSessions: true });
        } catch {
          failure = { code: 400, error: "Password could not be changed. Please use a stronger, uncompromised password and try again." };
          tx.rollback();
        }
      }
    });
  } catch (error) {
    if (!(error instanceof TransactionRollbackError)) throw error;
  }
  if (failure) { res.status(failure.code).json({ error: failure.error }); return; }
  await audit(res, parsed.data.status === "resolved" ? "reset_request.approved" : "reset_request.rejected", { type: "reset_request", id, label: handledEmail });
  res.json({ message: parsed.data.status === "resolved" ? "Password updated. Share the new password securely with the verified user." : "Request rejected." });
});
export default router;