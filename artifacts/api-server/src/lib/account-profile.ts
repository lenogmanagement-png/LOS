import { accounts } from "@workspace/db";

// Explicit allowlist: recovery hashes/tokens must never leave the server.
export const accountProfileColumns = {
  id: accounts.id, email: accounts.email, fullName: accounts.fullName,
  departmentId: accounts.departmentId, roles: accounts.roles, role: accounts.role, announcer: accounts.announcer, createdAt: accounts.createdAt,
};
export function accountProfile(account: typeof accounts.$inferSelect) {
  const { id, email, fullName, role, roles, announcer, createdAt, departmentId } = account;
  return { id, email, fullName, role, roles, announcer, createdAt, departmentId };
}
