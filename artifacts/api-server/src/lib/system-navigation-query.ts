import { and, asc, eq } from "drizzle-orm";
import { systems, systemAccess } from "@workspace/db/schema";
import type { db } from "@workspace/db";

export function navigationSystemsQuery(database: Pick<typeof db, "select">, accountId: string, systemId?: number) {
  return database.select({ id: systems.id, name: systems.name, launchUrl: systems.launchUrl })
    .from(systems).innerJoin(systemAccess, eq(systemAccess.systemId, systems.id))
    .where(and(eq(systemAccess.accountId, accountId), systemId === undefined ? undefined : eq(systems.id, systemId)))
    .orderBy(asc(systems.name));
}
