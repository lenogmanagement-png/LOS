export type Role = "user" | "sysadmin" | "superadmin";

export const roleLabels: Record<Role, string> = {
  user: "User",
  sysadmin: "System Admin",
  superadmin: "Superadmin",
};

export const roleLabel = (role: string) => roleLabels[role as Role] ?? role;

// Must match canManageAnnouncements in artifacts/api-server/src/middlewares/auth.ts
export const canManageAnnouncements = (role?: string) => role === "superadmin" || role === "sysadmin";
