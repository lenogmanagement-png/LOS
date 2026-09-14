import { clerkClient } from "@clerk/express";
import { db, accounts, systemAccess } from "@workspace/db";
import { eq } from "drizzle-orm";
import { titleCase } from "./text";

export type ImportEntry = { email: string; fullName: string; passwordHash?: string | null };
export type ImportOutcome = { email: string; outcome: "created" | "existing" | "skipped" | "failed"; detail: string };

// ODOS stores `scrypt:<salt hex>:<key hex>` from Node's crypto.scrypt with default N/r/p, a 64-byte key,
// and the salt text itself as input. Clerk verifies that as a Werkzeug-style scrypt digest.
export function toClerkDigest(stored: string | null | undefined) {
  const match = stored?.match(/^scrypt:([0-9a-f]{32}):([0-9a-f]{128})$/);
  return match ? `scrypt:16384:8:1$${match[1]}$${match[2]}` : undefined;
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

    const [existing] = await db.select({ id: accounts.id }).from(accounts).where(eq(accounts.email, email));
    let accountId = existing?.id;
    if (existing) {
      results.push({ email, outcome: "existing", detail: "Already has a Lenog account. Password unchanged." });
    } else {
      const digest = toClerkDigest(entry.passwordHash);
      let userId: string;
      try {
        const user = await clerkClient.users.createUser({
          emailAddress: [email],
          firstName: fullName.split(" ")[0], lastName: fullName.split(" ").slice(1).join(" "),
          ...(digest ? { passwordDigest: digest, passwordHasher: "scrypt_werkzeug" as const } : { skipPasswordRequirement: true }),
          skipPasswordChecks: true, skipLegalChecks: true,
        });
        userId = user.id;
      } catch (error: any) {
        results.push({ email, outcome: "failed", detail: error?.errors?.[0]?.longMessage ?? "The sign-in service could not create this user." }); continue;
      }
      try {
        await db.insert(accounts).values({ id: userId, email, fullName, role: "user" });
      } catch {
        await clerkClient.users.deleteUser(userId).catch(() => undefined);
        results.push({ email, outcome: "failed", detail: "The account could not be saved." }); continue;
      }
      accountId = userId;
      results.push({ email, outcome: "created", detail: digest ? "Signs in with their existing password." : "No usable password. They must request a password reset." });
    }
    if (grantSystemId !== undefined && accountId) {
      await db.insert(systemAccess).values({ accountId, systemId: grantSystemId, grantedBy: adminId }).onConflictDoNothing();
    }
  }
  return results;
}
