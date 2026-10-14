import type { accounts } from "@workspace/db";

// Roles and navigation grants never enter ID tokens. Userinfo computes the
// optional navigation claims from the current registry instead.
export function userClaims(account: typeof accounts.$inferSelect, scope: string) {
  const scopes = scope.split(" ");
  return {
    ...(scopes.includes("email") && { email: account.email.toLowerCase(), email_verified: true }),
    ...(scopes.includes("profile") && { name: account.fullName }),
  };
}
