import { accounts } from "@workspace/db";

// Explicit allowlist: recovery hashes/tokens must never leave the server.
export const accountProfileColumns = {
  id: accounts.id, email: accounts.email, fullName: accounts.fullName,
  role: accounts.role, createdAt: accounts.createdAt,
};
export function accountProfile(account: typeof accounts.$inferSelect) {
  const { id, email, fullName, role, createdAt } = account;
  return { id, email, fullName, role, createdAt };
}
