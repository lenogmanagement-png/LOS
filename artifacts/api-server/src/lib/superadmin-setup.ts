import { clerkClient } from "@clerk/express";
import { db, accessRequests, accounts, resetRequests, systemAccess } from "@workspace/db";
import { eq } from "drizzle-orm";
import { logger } from "./logger";
import { titleCase } from "./text";
import { writeAudit } from "./audit";

type SetupInput = { email: string; password: string; name?: string };

// Gives an operator-chosen email a superadmin login in the current Clerk environment. If the email already
// has a Lenog account under another Clerk user ID (e.g. copied from development, which uses a separate Clerk),
// the account, its access grants and its audit references move to the new ID. Safe to run repeatedly.
export async function runSuperadminSetup({ email: rawEmail, password, name }: SetupInput) {
  const email = rawEmail.trim().toLowerCase();
  const [existing] = await db.select().from(accounts).where(eq(accounts.email, email));
  if (existing?.deletedAt) throw new Error("Deleted accounts require separately authorized recovery.");
  const fullName = existing?.fullName ?? titleCase(name ?? "");
  if (fullName.length < 2) throw new Error("Set BOOTSTRAP_SUPERADMIN_NAME: this email has no Lenog account yet.");

  const { data: [found] } = await clerkClient.users.getUserList({ emailAddress: [email] });
  let userId = found?.id;
  if (!userId) {
    const user = await clerkClient.users.createUser({
      emailAddress: [email], password,
      firstName: fullName.split(" ")[0], lastName: fullName.split(" ").slice(1).join(" "),
      skipLegalChecks: true,
    });
    userId = user.id;
    logger.info("Superadmin setup: sign-in created");
  }

  if (existing?.id === userId) {
    if (existing.role !== "superadmin") await db.update(accounts).set({ role: "superadmin", ...(existing.roles && { roles: [...new Set([...existing.roles, "superadmin" as const])] }) }).where(eq(accounts.id, userId));
    return "already-set-up" as const;
  }
  const newId = userId;
  await db.transaction(async tx => {
    // The email is unique, so park the old row's email while the new row takes it over.
    if (existing) await tx.update(accounts).set({ email: `${existing.id}@relinking.invalid` }).where(eq(accounts.id, existing.id));
    await tx.insert(accounts).values({ id: newId, email, fullName, historicalLastLoginAt: found?.lastSignInAt ? new Date(found.lastSignInAt) : null, loginHistoryCheckedAt: new Date(), role: "superadmin" });
    if (existing) {
      await tx.update(systemAccess).set({ accountId: newId }).where(eq(systemAccess.accountId, existing.id));
      await tx.update(systemAccess).set({ grantedBy: newId }).where(eq(systemAccess.grantedBy, existing.id));
      await tx.update(resetRequests).set({ resolvedBy: newId }).where(eq(resetRequests.resolvedBy, existing.id));
      await tx.update(accessRequests).set({ accountId: newId }).where(eq(accessRequests.accountId, existing.id));
      await tx.update(accessRequests).set({ resolvedBy: newId }).where(eq(accessRequests.resolvedBy, existing.id));
      await tx.delete(accounts).where(eq(accounts.id, existing.id));
    }
  });
  return existing ? "moved" as const : "created" as const;
}

// Operator-only bootstrap, never an endpoint. Server startup must not call this:
// retained BOOTSTRAP_SUPERADMIN_* secrets must not provision accounts on deployment.
export async function bootstrapSuperadmin() {
  const email = process.env.BOOTSTRAP_SUPERADMIN_EMAIL, password = process.env.BOOTSTRAP_SUPERADMIN_PASSWORD;
  if (!email || !password) return;
  if (!process.env.CLERK_SECRET_KEY?.startsWith("sk_live_")) {
    logger.info("Superadmin setup skipped: only runs on the published site");
    return;
  }
  try {
    const result = await runSuperadminSetup({ email, password, name: process.env.BOOTSTRAP_SUPERADMIN_NAME });
    if (result !== "already-set-up") {
      await writeAudit({ action: "superadmin.setup", target: { type: "user", label: email.trim().toLowerCase() }, details: { result } });
    }
    logger.warn({ result }, "Superadmin setup finished. Delete the BOOTSTRAP_SUPERADMIN_* Secrets and publish again.");
  } catch (error: any) {
    // Never log the error object itself: Clerk errors can echo request fields.
    logger.error({ errorType: error?.name, code: error?.errors?.[0]?.code, message: error?.errors ? undefined : error?.message }, "Superadmin setup failed");
  }
}
