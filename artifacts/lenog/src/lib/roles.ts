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
