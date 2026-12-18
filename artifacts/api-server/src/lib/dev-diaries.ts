import { createHash, timingSafeEqual } from "node:crypto";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { db, devDiaryEntries } from "@workspace/db";
import { logger } from "./logger";
import { DEV_DIARY_SEED, type SeedItem } from "./dev-diary-seed";

/* Max Dev Diaries: what changed in Lenog's systems, written for staff.

   Three ways in, all landing in dev_diary_entries:
   1. The built-in backfill (dev-diary-seed.ts), inserted at start when missing.
   2. POST /api/integration/dev-diaries, a bearer key endpoint the hourly development
      check calls when a ticket closes or development work goes live.
   3. Announcers, System Admins and superadmins add or edit entries by hand.

   source_key keeps every source idempotent. An entry a person has edited keeps its
   wording: the ingest only refreshes entries nobody has touched. Entries from tickets
   and development work are hidden, never deleted, so the backfill and the ingest can
   never bring a removed entry back. */

export const DEV_DIARY_SYSTEMS = ["los", "admin-system", "ticketing", "tms", "hrms", "odos", "crms", "hsems", "fms", "project-hub", "all"] as const;
export const DEV_DIARY_KINDS = ["new", "improvement", "fix"] as const;
export type DevDiarySource = "ticket" | "project" | "manual";
export const MIN_KEY_LENGTH = 32;
export const MAX_LIST = 1000;

type Row = typeof devDiaryEntries.$inferSelect;

export type DiaryValues = {
  title: string;
  summary: string;
  benefit: string;
  system: string;
  kind: string;
  deliveredOn: string;
  ticketRefs: string[];
  requestedBy: string | null;
};

// Plain text only: drop control characters except line breaks and tabs, trim, collapse 3+ blank lines.
export function cleanText(value: unknown): string {
  return String(value ?? "")
    .replace(/\r\n?/g, "\n")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
// A real calendar date between 2020 and a year from now; deliveredOn is always a Malaysia date.
export function validDeliveredOn(value: unknown): string | undefined {
  if (typeof value !== "string" || !DATE.test(value)) return undefined;
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return undefined;
  if (value < "2020-01-01" || date.getTime() > Date.now() + 366 * 86_400_000) return undefined;
  return value;
}

/** Shared checks after the generated zod schema: returns clean values or a message. */
export function diaryValues(raw: Record<string, unknown>, parsed: {
  title: string; summary: string; benefit?: string; system: string; kind: string;
  ticketRefs?: string[]; requestedBy?: string | null;
}): { values: DiaryValues } | { error: string } {
  const deliveredOn = validDeliveredOn(raw.deliveredOn);
  if (!deliveredOn) return { error: "Enter the date it went live as YYYY-MM-DD." };
  const title = cleanText(parsed.title).replace(/\s+/g, " ");
  const summary = cleanText(parsed.summary);
  if (!title || !summary) return { error: "Enter a title and what changed." };
  const ticketRefs = [...new Set((parsed.ticketRefs ?? []).map(ref => cleanText(ref).replace(/\s+/g, "")).filter(Boolean))];
  const requestedBy = cleanText(parsed.requestedBy ?? "").replace(/\s+/g, " ") || null;
  return {
    values: { title, summary, benefit: cleanText(parsed.benefit ?? ""), system: parsed.system, kind: parsed.kind, deliveredOn, ticketRefs, requestedBy },
  };
}

export const toPublicEntry = (row: Row) => ({
  id: row.id,
  title: row.title,
  summary: row.summary,
  benefit: row.benefit,
  system: row.system,
  kind: row.kind,
  deliveredOn: row.deliveredOn,
  ticketRefs: row.ticketRefs,
  requestedBy: row.requestedBy,
  source: row.source as DevDiarySource,
});

export const toManagedEntry = (row: Row) => ({
  ...toPublicEntry(row),
  visible: row.visible,
  sourceKey: row.sourceKey,
  editedByName: row.editedByName,
  editedAt: row.editedAt,
  createdAt: row.createdAt,
});

export const newestFirst = [desc(devDiaryEntries.deliveredOn), desc(devDiaryEntries.id)] as const;

export async function listEntries(options: { includeHidden: boolean }) {
  return db.select().from(devDiaryEntries)
    .where(options.includeHidden ? undefined : eq(devDiaryEntries.visible, true))
    .orderBy(...newestFirst)
    .limit(MAX_LIST);
}

/* ---------- Ingest key ---------- */

const digest = (value: string) => createHash("sha256").update(value, "utf8").digest();

/** DEV_DIARY_INGEST_KEY plus an optional _NEXT for rotation without downtime; short keys are ignored. */
export function configuredIngestKeys(env: NodeJS.ProcessEnv = process.env): Buffer[] {
  const keys: Buffer[] = [];
  for (const name of ["DEV_DIARY_INGEST_KEY", "DEV_DIARY_INGEST_KEY_NEXT"]) {
    const value = (env[name] ?? "").trim();
    if (!value) continue;
    if (value.length < MIN_KEY_LENGTH) {
      logger.error({ secret: name }, `Dev diary ingest key ignored: shorter than ${MIN_KEY_LENGTH} characters`);
      continue;
    }
    keys.push(digest(value));
  }
  return keys;
}

export function bearerMatches(header: string | undefined, keys: Buffer[]): boolean {
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header ?? "");
  if (!match) return false;
  const presented = digest(match[1]);
  // Compare against every key so timing never tells which one matched.
  let ok = false;
  for (const key of keys) ok = timingSafeEqual(presented, key) || ok;
  return ok;
}

/* ---------- Upsert from the ingest and the backfill ---------- */

export type IngestItem = DiaryValues & { sourceKey: string; source: "ticket" | "project"; visible?: boolean };
export type IngestCounts = { created: number; updated: number; unchanged: number; keptEdited: number };

const sameValues = (row: Row, item: DiaryValues) =>
  row.title === item.title && row.summary === item.summary && row.benefit === item.benefit &&
  row.system === item.system && row.kind === item.kind && row.deliveredOn === item.deliveredOn &&
  (row.requestedBy ?? null) === item.requestedBy &&
  row.ticketRefs.length === item.ticketRefs.length && row.ticketRefs.every((ref, i) => ref === item.ticketRefs[i]);

/**
 * Inserts new entries and refreshes untouched ones. `refresh: false` (the backfill) only inserts
 * missing keys, so restarting the server never changes an entry. Runs in one transaction.
 */
export async function upsertEntries(items: IngestItem[], options: { refresh: boolean }): Promise<IngestCounts> {
  const counts: IngestCounts = { created: 0, updated: 0, unchanged: 0, keptEdited: 0 };
  if (!items.length) return counts;
  await db.transaction(async tx => {
    // One writer at a time, so two overlapping runs cannot both insert the same key.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('lenog:dev-diaries'))`);
    const now = new Date();
    for (const item of items) {
      const { sourceKey, source, visible, ...values } = item;
      const [existing] = await tx.select().from(devDiaryEntries).where(eq(devDiaryEntries.sourceKey, sourceKey)).for("update");
      if (!existing) {
        await tx.insert(devDiaryEntries).values({ ...values, sourceKey, source, visible: visible ?? true, createdAt: now, updatedAt: now });
        counts.created++;
      } else if (!options.refresh || sameValues(existing, values)) {
        counts.unchanged++;
      } else if (existing.editedAt) {
        counts.keptEdited++;
      } else {
        const [changed] = await tx.update(devDiaryEntries).set({ ...values, updatedAt: now })
          .where(and(eq(devDiaryEntries.id, existing.id), isNull(devDiaryEntries.editedAt))).returning({ id: devDiaryEntries.id });
        if (changed) counts.updated++; else counts.keptEdited++;
      }
    }
  });
  return counts;
}

/** The backfill as typed items, checked the same way as the ingest. Throws on a bad entry. */
export function seedItems(): IngestItem[] {
  const keys = new Set<string>();
  return DEV_DIARY_SEED.map((entry: SeedItem) => {
    const result = diaryValues(entry as unknown as Record<string, unknown>, entry);
    if ("error" in result) throw new Error(`Dev diary seed ${entry.sourceKey}: ${result.error}`);
    if (keys.has(entry.sourceKey)) throw new Error(`Dev diary seed ${entry.sourceKey}: duplicate key`);
    if (!(DEV_DIARY_SYSTEMS as readonly string[]).includes(entry.system) || !(DEV_DIARY_KINDS as readonly string[]).includes(entry.kind)) {
      throw new Error(`Dev diary seed ${entry.sourceKey}: unknown system or kind`);
    }
    keys.add(entry.sourceKey);
    return { ...result.values, sourceKey: entry.sourceKey, source: entry.source };
  });
}

/** Called once at start. Never fails the server: a missing table (schema not pushed yet) is only logged. */
export async function seedDevDiaries() {
  try {
    const counts = await upsertEntries(seedItems(), { refresh: false });
    if (counts.created) logger.info({ created: counts.created }, "Max Dev Diaries backfill added entries");
  } catch (error: any) {
    logger.error({ errorType: error?.name, message: error?.message }, "Max Dev Diaries backfill skipped");
  }
}
