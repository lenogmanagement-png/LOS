import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { db, systemAccess, systems } from "@workspace/db";
import { signIntegrationRequest } from "./sso";
import { isHttpsUrl } from "./urls";
import { logger } from "./logger";

// "My TMS tasks" on the home page: the signed-in person's open TMS tasks, read live from TMS over the
// system data connection (docs/system-data-connection.md, Lenog → system). TMS's side is
// GET <integration URL>/people/:lenogSub/open-tasks?email=, which returns only that person's tasks
// with a fixed field list. The person is always the session's account: never taken from the browser.
// Nothing is written to the database; results are cached in memory for a short time only.

export const TMS_TIMEOUT_MS = 4_000;
export const FRESH_MS = 60_000;
export const STALE_MS = 15 * 60_000;
const MAX_CACHE_ENTRIES = 2_000;
const MAX_ITEMS = 50;

export type TmsTask = {
  id: string;
  title: string;
  status: string;
  currentStatus: string | null;
  priority: string;
  dueDate: string | null;
  department: string | null;
  parentTitle: string | null;
  url: string;
};

export type TmsTasksResult =
  | { state: "hidden" }
  | { state: "unlinked"; openUrl: string }
  | { state: "unavailable"; openUrl: string }
  | { state: "ok"; openUrl: string; total: number; items: TmsTask[]; fetchedAt: string; stale: boolean };

type Account = { id: string; email: string };
type TmsSystem = { clientId: string; integrationUrl: string; launchUrl: string };
type Fetched = { linked: false } | { linked: true; total: number; items: Omit<TmsTask, "url">[] };

// Which registry entries are TMS, by client ID (dev and published differ, so several may be listed).
export function tmsClientIds(value = process.env.LOS_TMS_CLIENT_ID): string[] {
  return (value ?? "").split(",").map(id => id.trim()).filter(Boolean);
}

async function findTmsSystem(accountId: string): Promise<TmsSystem | null> {
  const ids = tmsClientIds();
  if (ids.length === 0) return null;
  const [system] = await db
    .select({ clientId: systems.clientId, integrationUrl: systems.integrationUrl, launchUrl: systems.launchUrl })
    .from(systems)
    .innerJoin(systemAccess, and(eq(systemAccess.systemId, systems.id), eq(systemAccess.accountId, accountId)))
    .where(and(inArray(systems.clientId, ids), eq(systems.integrationEnabled, true), isNotNull(systems.integrationUrl)))
    .limit(1);
  return system?.integrationUrl ? (system as TmsSystem) : null;
}

// Why the card is hidden, for superadmins only (the route never shows this to other staff). Checks the
// same conditions as findTmsSystem one at a time. Client IDs are not secrets: they appear in sign-in URLs.
export type HiddenReason = "not_configured" | "system_not_found" | "connection_off" | "no_api_address" | "no_access" | "unknown";
export async function diagnoseHidden(accountId: string): Promise<{ reason: HiddenReason; configuredClientIds: string[] }> {
  const configuredClientIds = tmsClientIds();
  if (configuredClientIds.length === 0) return { reason: "not_configured", configuredClientIds };
  const rows = await db
    .select({ id: systems.id, enabled: systems.integrationEnabled, url: systems.integrationUrl })
    .from(systems)
    .where(inArray(systems.clientId, configuredClientIds));
  if (rows.length === 0) return { reason: "system_not_found", configuredClientIds };
  const connected = rows.filter(row => row.enabled);
  if (connected.length === 0) return { reason: "connection_off", configuredClientIds };
  const reachable = connected.filter(row => row.url);
  if (reachable.length === 0) return { reason: "no_api_address", configuredClientIds };
  const [grant] = await db
    .select({ systemId: systemAccess.systemId })
    .from(systemAccess)
    .where(and(eq(systemAccess.accountId, accountId), inArray(systemAccess.systemId, reachable.map(row => row.id))))
    .limit(1);
  return { reason: grant ? "unknown" : "no_access", configuredClientIds };
}

// TMS's Lenog sign-in accepts returnTo=/tasks/<id> and lands on that task afterwards.
export function taskUrl(launchUrl: string, taskId: string): string {
  if (!isHttpsUrl(launchUrl)) return launchUrl;
  const url = new URL(launchUrl);
  url.searchParams.set("returnTo", `/tasks/${taskId}`);
  return url.toString();
}

const str = (v: unknown, max: number) => (typeof v === "string" && v.length <= max ? v : undefined);
const optStr = (v: unknown, max: number) => (v === null || v === undefined ? null : str(v, max) ?? null);

// Re-validates TMS's answer field by field; anything unexpected is dropped, never passed through.
export function parseTmsResponse(body: unknown): Fetched | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  if (b.linked === false) return { linked: false };
  if (b.linked !== true || !Array.isArray(b.items) || typeof b.total !== "number" || !Number.isInteger(b.total) || b.total < 0) return null;
  const items: Omit<TmsTask, "url">[] = [];
  for (const raw of b.items.slice(0, MAX_ITEMS)) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const id = str(r.id, 64), title = str(r.title, 500);
    if (!id || !/^[A-Za-z0-9_-]+$/.test(id) || !title) continue;
    const dueDate = optStr(r.dueDate, 40);
    items.push({
      id,
      title,
      status: str(r.status, 20) ?? "todo",
      currentStatus: optStr(r.currentStatus, 20),
      priority: str(r.priority, 20) ?? "medium",
      dueDate: dueDate && !Number.isNaN(Date.parse(dueDate)) ? dueDate : null,
      department: optStr(r.department, 200),
      parentTitle: optStr(r.parentTitle, 500),
    });
  }
  return { linked: true, total: Math.max(b.total, items.length), items };
}

export function openTasksPath(account: Account): string {
  return `/people/${encodeURIComponent(account.id)}/open-tasks?email=${encodeURIComponent(account.email.trim().toLowerCase())}`;
}

async function fetchFromTms(system: TmsSystem, account: Account): Promise<Fetched> {
  const htu = openTasksPath(account);
  const token = await signIntegrationRequest(system.clientId, { resource: "open-tasks", htm: "GET", htu });
  const response = await fetch(`${system.integrationUrl}${htu}`, {
    headers: { authorization: `Bearer ${token}`, accept: "application/json" },
    redirect: "manual",
    signal: AbortSignal.timeout(TMS_TIMEOUT_MS),
  });
  if (response.status !== 200) throw new Error(`TMS answered ${response.status}`);
  const parsed = parseTmsResponse(await response.json());
  if (!parsed) throw new Error("TMS answered with an unexpected body");
  return parsed;
}

type CacheEntry = { at: number; data: Fetched; key: string };

export function createTmsTasksService(deps: {
  findSystem?: (accountId: string) => Promise<TmsSystem | null>;
  fetchTasks?: (system: TmsSystem, account: Account) => Promise<Fetched>;
  now?: () => number;
  onError?: (error: unknown) => void;
} = {}) {
  const findSystem = deps.findSystem ?? findTmsSystem;
  const fetchTasks = deps.fetchTasks ?? fetchFromTms;
  const now = deps.now ?? Date.now;
  const cache = new Map<string, CacheEntry>();
  const inFlight = new Map<string, Promise<Fetched>>();

  function remember(accountId: string, entry: CacheEntry) {
    cache.delete(accountId);
    cache.set(accountId, entry);
    while (cache.size > MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value!);
  }

  function present(system: TmsSystem, entry: CacheEntry, stale: boolean): TmsTasksResult {
    const openUrl = system.launchUrl;
    if (!entry.data.linked) return { state: "unlinked", openUrl };
    return {
      state: "ok",
      openUrl,
      total: entry.data.total,
      items: entry.data.items.map(item => ({ ...item, url: taskUrl(system.launchUrl, item.id) })),
      fetchedAt: new Date(entry.at).toISOString(),
      stale,
    };
  }

  async function get(account: Account, { refresh = false } = {}): Promise<TmsTasksResult> {
    // Access and the connection switch are re-checked on every request, even when cached.
    const system = await findSystem(account.id);
    if (!system) return { state: "hidden" };
    const key = `${system.clientId}\n${system.integrationUrl}\n${account.email}`;
    const cached = cache.get(account.id);
    const usable = cached && cached.key === key ? cached : undefined;
    if (usable && !refresh && now() - usable.at < FRESH_MS) return present(system, usable, false);

    let pending = inFlight.get(account.id);
    if (!pending) {
      pending = fetchTasks(system, account).finally(() => inFlight.delete(account.id));
      inFlight.set(account.id, pending);
    }
    try {
      const data = await pending;
      const entry = { at: now(), data, key };
      remember(account.id, entry);
      return present(system, entry, false);
    } catch (error) {
      deps.onError?.(error);
      if (usable && now() - usable.at < STALE_MS) return present(system, usable, true);
      return { state: "unavailable", openUrl: system.launchUrl };
    }
  }

  return { get, clear: () => cache.clear() };
}

// Logs only the error kind and message (status code or timeout), never task content or tokens.
export const tmsTasksService = createTmsTasksService({
  onError: (error: any) => logger.warn({ errorType: error?.name, message: error?.message }, "TMS open tasks request failed"),
});
