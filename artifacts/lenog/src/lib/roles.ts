import type { AssignedRole } from "@workspace/api-client-react";

export type { AssignedRole };
export type Role = "user" | "sysadmin" | "superadmin";

export const roleLabels: Record<Role, string> = {
  user: "User",
  sysadmin: "System Admin",
  superadmin: "Superadmin",
};

// Existing administrator access is retained; Announcer is an additive permission.
export const canManageAnnouncements = (account?: { role: string; announcer?: boolean }) =>
  !!account && (account.role === "superadmin" || account.role === "sysadmin" || account.announcer === true);

export const assignedRoleLabels: Record<AssignedRole, string> = {
  ...roleLabels,
  announcer: "Announcer",
  general_info_admin: "General Info Admin",
  hr_admin: "HR Admin",
};
export const roleLabel = (role: string) => assignedRoleLabels[role as AssignedRole] ?? role;

export const canManageGeneralInfo = (account: { role: string; roles?: AssignedRole[] | null }) =>
  account.role === "superadmin" || account.roles?.includes("general_info_admin") === true;

export const canManageHrDocuments = (account: { role: string; roles?: AssignedRole[] | null }) =>
  account.role === "superadmin" || account.roles?.includes("hr_admin") === true;

export function assignedRoles(account: { role: string; announcer?: boolean; roles?: AssignedRole[] | null }): AssignedRole[] {
  return account.roles ?? [account.role as Role, ...(account.announcer ? ["announcer" as const] : [])];
}
