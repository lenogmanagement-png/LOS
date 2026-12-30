import { and, asc, eq, gt, isNull } from "drizzle-orm";
import { accounts, db, departments, systemAccess } from "@workspace/db";

// The staff list a connected system may read over the data connection (docs/system-data-connection.md).
// It names everyone registered in Lenog, not only people granted that system, so it is limited to the
// client IDs listed here. Owner's decision for HRMS, 2026-12-30: every Lenog user is registered in HRMS.
// Never add Lenog roles, password or recovery fields: they stay in Lenog.

const MAX_LIMIT = 500;

export function staffDirectoryClientIds(value = process.env.LOS_STAFF_DIRECTORY_CLIENT_IDS): string[] {
  return (value ?? "").split(",").map(id => id.trim()).filter(Boolean);
}

export type StaffQuery = { limit: number; cursor: string | null };

export function parseStaffQuery(query: Record<string, unknown>): StaffQuery | null {
  const { limit = "100", cursor } = query;
  if (typeof limit !== "string" || !/^\d{1,3}$/.test(limit) || Number(limit) < 1 || Number(limit) > MAX_LIMIT) return null;
  if (cursor !== undefined && (typeof cursor !== "string" || !cursor || cursor.length > 200)) return null;
  return { limit: Number(limit), cursor: cursor ?? null };
}

export type StaffItem = {
  /** The Lenog account ID: the same value as `sub` when the person signs in. */
  id: string;
  email: string;
  fullName: string;
  department: string | null;
  /** Whether the person may open the calling system from Lenog. */
  hasAccess: boolean;
};

export async function listStaff(systemId: number, { limit, cursor }: StaffQuery): Promise<{ items: StaffItem[]; nextCursor: string | null }> {
  const rows = await db
    .select({ id: accounts.id, email: accounts.email, fullName: accounts.fullName, department: departments.name, grant: systemAccess.systemId })
    .from(accounts)
    .leftJoin(departments, eq(departments.id, accounts.departmentId))
    .leftJoin(systemAccess, and(eq(systemAccess.accountId, accounts.id), eq(systemAccess.systemId, systemId)))
    .where(and(isNull(accounts.deletedAt), cursor === null ? undefined : gt(accounts.id, cursor)))
    .orderBy(asc(accounts.id))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  return {
    items: page.map(({ grant, ...person }) => ({ ...person, hasAccess: grant !== null })),
    nextCursor: rows.length > limit ? page[page.length - 1]!.id : null,
  };
}
