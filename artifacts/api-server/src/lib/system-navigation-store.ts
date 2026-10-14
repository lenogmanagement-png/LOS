import { db } from "@workspace/db";
import { navigationSystemsQuery } from "./system-navigation-query";

// Always read current registry entries and grants. No roles, credentials, account
// lists, or cached access decisions are exposed to a connected system.
export async function loadNavigationSystems(accountId: string, systemId?: number) {
  return navigationSystemsQuery(db, accountId, systemId);
}
