export type ExportedUser = { email: string; fullName: string; passwordHash: string | null };

// Reads a user export file. Accepts the export object itself, or the shapes database tools produce when the
// object comes from a query: a one-row array, a single-column row ({"json_build_object": {...}}), or JSON text.
export function parseExportFile(text: string): ExportedUser[] {
  let data: any = JSON.parse(text);
  for (let depth = 0; depth < 4 && !Array.isArray(data?.users); depth++) {
    if (typeof data === "string") data = JSON.parse(data);
    else if (Array.isArray(data) && data.length === 1) data = data[0];
    else if (data && typeof data === "object" && Object.keys(data).length === 1) data = Object.values(data)[0];
    else break;
  }
  if (!Array.isArray(data?.users) || !data.users.length) throw new Error("No users found");
  return data.users.map((user: any) => ({
    email: String(user?.email ?? "").trim(),
    fullName: String(user?.fullName ?? "").trim(),
    passwordHash: typeof user?.passwordHash === "string" ? user.passwordHash : null,
  }));
}
