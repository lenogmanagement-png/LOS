import type { DevDiaryEntry, DevDiaryKind, DevDiarySystem } from "@workspace/api-client-react";

// Labels for Max Dev Diaries. Codes come from the API (DevDiarySystem / DevDiaryKind).
export const systemLabels: Record<DevDiarySystem, string> = {
  los: "Lenog Portal",
  "admin-system": "Admin System",
  ticketing: "Ticket System",
  tms: "Task Management (TMS)",
  hrms: "HRMS",
  odos: "Operations System (ODOS)",
  crms: "CRM",
  hsems: "HSE MS",
  fms: "FMS",
  "project-hub": "Project Hub",
  all: "All systems",
};
export const systemOrder = Object.keys(systemLabels) as DevDiarySystem[];

export const kindLabels: Record<DevDiaryKind, string> = {
  new: "New feature",
  improvement: "Improvement",
  fix: "Fix",
};
export const kindClass: Record<DevDiaryKind, string> = {
  new: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  improvement: "bg-sky-50 text-sky-800 ring-sky-200",
  fix: "bg-amber-50 text-amber-800 ring-amber-200",
};

/** "2026-12-16" as a local calendar date, so it never shifts a day in any time zone. */
export function parseDay(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d);
}
export const formatDay = (day: string) =>
  parseDay(day).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
export const monthKey = (day: string) => day.slice(0, 7);
export const formatMonth = (key: string) =>
  parseDay(`${key}-01`).toLocaleDateString("en-GB", { month: "long", year: "numeric" });

/** Today in Malaysia, the date entries are recorded in. */
export function todayInMalaysia(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** An entry for "All systems" belongs under every system filter. */
export const matchesSystem = (entry: Pick<DevDiaryEntry, "system">, system: DevDiarySystem | "any") =>
  system === "any" || entry.system === system || entry.system === "all";

export function matchesSearch(entry: DevDiaryEntry, query: string) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = [entry.title, entry.summary, entry.benefit, entry.requestedBy ?? "", systemLabels[entry.system], ...entry.ticketRefs]
    .join(" ").toLowerCase();
  return words.every(word => text.includes(word));
}

/** Groups entries (already newest first) by month, keeping order. */
export function groupByMonth<T extends { deliveredOn: string }>(entries: T[]) {
  const groups: { key: string; entries: T[] }[] = [];
  for (const entry of entries) {
    const key = monthKey(entry.deliveredOn);
    const last = groups[groups.length - 1];
    if (last?.key === key) last.entries.push(entry);
    else groups.push({ key, entries: [entry] });
  }
  return groups;
}

/** "#13, 14" style ticket list, entered as free text in the editor. */
export const parseTicketRefs = (value: string) =>
  [...new Set(value.split(/[,\s]+/).map(ref => ref.trim()).filter(Boolean).map(ref => (/^\d+$/.test(ref) ? `#${ref}` : ref)))].slice(0, 10);
