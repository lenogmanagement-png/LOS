import { clerkClient } from "@clerk/express";
import { db, accounts, systemAccess } from "@workspace/db";
import { eq } from "drizzle-orm";
import { titleCase } from "./text";

export type ImportEntry = { email: string; fullName: string; passwordHash?: string | null };
export type ImportOutcome = { email: string; outcome: "created" | "existing" | "skipped" | "failed"; detail: string };

// Maps a stored hash to a Clerk password import, or undefined when Clerk can't verify it.
// - ODOS: `scrypt:<salt hex>:<key hex>` from Node's crypto.scrypt with default N/r/p, a 64-byte key and the salt
//   text itself as input, which Clerk verifies as a Werkzeug-style scrypt digest.
// - Task Management System: standard bcrypt modular-crypt strings ($2a$/$2b$/$2y$), imported as-is.
export function toClerkPassword(stored: string | null | undefined) {
  if (!stored) return undefined;
  const scrypt = stored.match(/^scrypt:([0-9a-f]{32}):([0-9a-f]{128})$/);
  if (scrypt) return { passwordDigest: `scrypt:16384:8:1$${scrypt[1]}$${scrypt[2]}`, passwordHasher: "scrypt_werkzeug" as const };
  if (/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(stored)) return { passwordDigest: stored, passwordHasher: "bcrypt" as const };
  return undefined;
}

// Imported users always get the plain user role: superadmin rights are never granted through an import.
export async function importUsers(entries: ImportEntry[], grantSystemId: number | undefined, adminId: string) {
  const results: ImportOutcome[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    const email = entry.email.trim().toLowerCase();
    const fullName = titleCase(entry.fullName);
    if (seen.has(email)) { results.push({ email, outcome: "skipped", detail: "Listed more than once in the file." }); continue; }
    seen.add(email);
    if (fullName.length < 2) { results.push({ email, outcome: "skipped", detail: "Missing full name." }); continue; }

    const [existing] = await db.select({ id: accounts.id, deletedAt: accounts.deletedAt }).from(accounts).where(eq(accounts.email, email));
    if (existing?.deletedAt) {
      results.push({ email, outcome: "skipped", detail: "This account has been deleted. Import cannot restore it or grant access." }); continue;
    }
    let accountId = existing?.id;
    if (existing) {
      results.push({ email, outcome: "existing", detail: "Already has a Lenog account. Password unchanged." });
    } else {
      const imported = toClerkPassword(entry.passwordHash);
      let userId: string;
      try {
        const user = await clerkClient.users.createUser({
          emailAddress: [email],
          firstName: fullName.split(" ")[0], lastName: fullName.split(" ").slice(1).join(" "),
          ...(imported ?? { skipPasswordRequirement: true }),
          skipPasswordChecks: true, skipLegalChecks: true,
        });
        userId = user.id;
      } catch (error: any) {
        results.push({ email, outcome: "failed", detail: error?.errors?.[0]?.longMessage ?? "The sign-in service could not create this user." }); continue;
      }
      try {
        await db.insert(accounts).values({ id: userId, email, fullName, loginHistoryCheckedAt: new Date(), role: "user" });
      } catch {
        await clerkClient.users.deleteUser(userId).catch(() => undefined);
        results.push({ email, outcome: "failed", detail: "The account could not be saved." }); continue;
      }
      accountId = userId;
      results.push({ email, outcome: "created", detail: imported ? "Signs in with their existing password." : "No usable password. They must request a password reset." });
    }
    if (grantSystemId !== undefined && accountId) {
      await db.insert(systemAccess).values({ accountId, systemId: grantSystemId, grantedBy: adminId }).onConflictDoNothing();
    }
  }
  return results;
}
