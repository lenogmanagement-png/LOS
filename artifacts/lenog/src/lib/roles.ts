export type Role = "user" | "sysadmin" | "superadmin";

export const roleLabels: Record<Role, string> = {
  user: "User",
  sysadmin: "System Admin",
  superadmin: "Superadmin",
};

export const roleLabel = (role: string) => roleLabels[role as Role] ?? role;

// Existing administrator access is retained; Announcer is an additive permission.
export const canManageAnnouncements = (account?: { role: string; announcer?: boolean }) =>
  !!account && (account.role === "superadmin" || account.role === "sysadmin" || account.announcer === true);

export type AssignedRole = Role | "announcer";
export const assignedRoleLabels: Record<AssignedRole, string> = {
  ...roleLabels,
  announcer: "Announcer",
};
export function assignedRoles(account: { role: string; announcer?: boolean; roles?: AssignedRole[] | null }): AssignedRole[] {
  return account.roles ?? [account.role as Role, ...(account.announcer ? ["announcer" as const] : [])];
}
