import { type ReactNode, useMemo, useState } from "react";
import { format, formatDistanceToNowStrict, isToday, isYesterday } from "date-fns";
import { motion } from "framer-motion";
import {
  AppWindow, CalendarDays, Check, ClipboardList, ImageIcon, KeyRound, type LucideIcon, Megaphone, Pencil, Search, ShieldCheck, Trash2, Upload, UserPlus, UserRound, Users, X,
} from "lucide-react";
import { useListAuditLog, getListAuditLogQueryKey, listAuditLog, type AuditEntry } from "@workspace/api-client-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { initials } from "@/lib/initials";
import { hrSectionName } from "@/lib/hr-sections";
import { roleLabel } from "@/lib/roles";
import { ease } from "@/lib/motion";

const PAGE_SIZE = 50;
const fieldNames: Record<string, string> = {
  name: "name", simpleViewName: "simple view name", description: "short description", details: "details", modules: "modules",
  launchUrl: "login-start address", redirectUris: "redirect addresses",
  title: "title", summary: "summary", body: "details", linkUrl: "link", visible: "visibility",
  startsAt: "start date", endsAt: "end date", image: "image",
};
const tones = {
  green: "bg-emerald-50 text-emerald-700",
  red: "bg-red-50 text-red-600",
  amber: "bg-amber-50 text-amber-700",
  brand: "bg-[#0D7259]/10 text-[#0D7259]",
  gray: "bg-gray-100 text-gray-600",
};
type Person = { name: string; email?: string };
type Described = { text: ReactNode; icon: LucideIcon; tone: keyof typeof tones; extra?: ReactNode };

const Strong = ({ children }: { children: ReactNode }) => <span className="font-medium text-gray-900">{children}</span>;
const Chip = ({ className, children }: { className: string; children: ReactNode }) => (
  <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${className}`}>{children}</span>
);

// Turns a stored log entry into a readable sentence. Unknown actions fall back to their raw name.
function describe(entry: AuditEntry): Described {
  const details = entry.details as Record<string, any>;
  const target = <Strong>{entry.targetLabel}</Strong>;
  switch (entry.action) {
    case "user.roles_changed":
      return { text: <>changed {target}'s roles to <Strong>{Array.isArray(details.to) ? details.to.map(roleLabel).join(", ") : ""}</Strong></>, icon: ShieldCheck, tone: "amber" };
    case "department.created":
      return { text: <>added the department {target}</>, icon: Users, tone: "green" };
    case "department.updated":
      return { text: <>renamed the department <Strong>{details.previousName}</Strong> to {target}</>, icon: Pencil, tone: "brand" };
    case "department.deleted":
      return { text: <>removed the department {target}</>, icon: Trash2, tone: "red" };
    case "user.department_changed":
      return { text: <>set {target}'s department to <Strong>{details.departmentName ?? "Not assigned"}</Strong></>, icon: Users, tone: "brand" };
    case "user.created":
      return { text: <>created the account for {target}</>, icon: UserPlus, tone: "green", extra: details.email && <Chip className={tones.gray}>{details.email}</Chip> };
    case "user.reactivated":
      return { text: <>reactivated the original account for {target}</>, icon: UserPlus, tone: "green", extra: details.email && <Chip className={tones.gray}>{details.email}</Chip> };
    case "account.password_reset_initiated":
      return { text: <>initiated a password reset for {target}</>, icon: KeyRound, tone: "amber", extra: details.email && <Chip className={tones.gray}>{details.email}</Chip> };
    case "account.password_reset_verified":
      return { text: <>verified a temporary password for {target}</>, icon: KeyRound, tone: "amber" };
    case "account.password_reset_completed":
      return { text: <>completed the password reset for {target}</>, icon: KeyRound, tone: "green" };
    case "account.recovery_failed":
      return { text: <>could not complete account recovery for {target}</>, icon: KeyRound, tone: "red" };
    case "user.deleted":
      return { text: <>deleted the account for {target}</>, icon: Trash2, tone: "red", extra: details.email && <Chip className={tones.gray}>{details.email}</Chip> };
    case "user.announcer_changed":
      return { text: <>{details.enabled ? "granted" : "removed"} Announcer privileges {details.enabled ? "for" : "from"} {target}</>, icon: ShieldCheck, tone: "amber" };
    case "user.role_changed":
      return { text: <>changed {target}'s role from <Strong>{roleLabel(details.from)}</Strong> to <Strong>{roleLabel(details.to)}</Strong></>, icon: ShieldCheck, tone: "amber" };
    case "reset_request.approved":
      return { text: <>approved the password reset for {target}</>, icon: KeyRound, tone: "green" };
    case "reset_request.rejected":
      return { text: <>rejected the password reset for {target}</>, icon: KeyRound, tone: "red" };
    case "system.created":
      return { text: <>added the system {target}</>, icon: AppWindow, tone: "green" };
    case "homepage_shortcut.updated":
      return { text: <>updated the homepage shortcut {target}</>, icon: Pencil, tone: "brand" };
    case "system.updated":
      return {
        text: <>edited {target}</>, icon: Pencil, tone: "brand",
        extra: Array.isArray(details.changed) && (
          <span className="text-xs text-gray-500">
            Changed {details.changed.map((field: string) => fieldNames[field] ?? field).join(", ")}
            {details.previousName && <> · was "{details.previousName}"</>}
          </span>
        ),
      };
    case "system.secret_rotated":
      return { text: <>created a new client secret for {target}</>, icon: KeyRound, tone: "amber" };
    case "system.removed":
      return { text: <>removed the system {target}</>, icon: Trash2, tone: "red" };
    case "system.access_changed": {
      const added: Person[] = details.added ?? [];
      const removed: Person[] = details.removed ?? [];
      return {
        text: <>changed who can use {target}</>, icon: Users, tone: "brand",
        extra: (
          <div className="flex flex-wrap gap-1.5">
            {added.map(person => <Chip key={`+${person.email ?? person.name}`} className={tones.green}>+ {person.name}</Chip>)}
            {removed.map(person => <Chip key={`-${person.email ?? person.name}`} className={tones.red}>− {person.name}</Chip>)}
          </div>
        ),
      };
    }
    case "system.preview_updated":
      return { text: <>updated the preview image for {target}</>, icon: ImageIcon, tone: "brand" };
    case "system.preview_removed":
      return { text: <>removed the preview image for {target}</>, icon: ImageIcon, tone: "gray" };
    case "system.icon_updated":
      return { text: <>updated the simple view icon for {target}</>, icon: ImageIcon, tone: "brand" };
    case "system.icon_removed":
      return { text: <>removed the simple view icon for {target}</>, icon: ImageIcon, tone: "gray" };
    case "access_request.created":
      return { text: <>requested access to {target}</>, icon: AppWindow, tone: "amber", extra: details.reason && <span className="text-xs italic text-gray-500">"{details.reason}"</span> };
    case "access_request.approved":
      return { text: <>approved <Strong>{details.userName}</Strong>'s access to <Strong>{details.systemName}</Strong></>, icon: Check, tone: "green" };
    case "access_request.rejected":
      return { text: <>rejected <Strong>{details.userName}</Strong>'s access to <Strong>{details.systemName}</Strong></>, icon: X, tone: "red" };
    case "users.imported":
      return {
        text: <>imported users{details.grantedSystem && <> with access to <Strong>{details.grantedSystem}</Strong></>}</>, icon: Upload, tone: "brand",
        extra: (
          <span className="text-xs text-gray-500">
            {details.created ?? 0} created · {details.existing ?? 0} already had accounts · {details.skipped ?? 0} skipped · {details.failed ?? 0} failed
          </span>
        ),
      };
    case "account.password_changed":
      return { text: <>changed their own password</>, icon: KeyRound, tone: "gray" };
    case "announcement.created":
      return { text: <>posted the announcement {target}</>, icon: Megaphone, tone: "green" };
    case "announcement.updated":
      return {
        text: <>edited the announcement {target}</>, icon: Megaphone, tone: "brand",
        extra: Array.isArray(details.changed) && (
          <span className="text-xs text-gray-500">
            Changed {details.changed.map((field: string) => fieldNames[field] ?? field).join(", ")}
            {details.previousTitle && <> · was "{details.previousTitle}"</>}
            {typeof details.visible === "boolean" && <> · now {details.visible ? "shown" : "hidden"}</>}
          </span>
        ),
      };
    case "announcement.deleted":
      return { text: <>removed the announcement {target}</>, icon: Megaphone, tone: "red" };
    case "announcement.reordered":
      return { text: <>changed the order of the announcements</>, icon: Megaphone, tone: "gray" };
    case "calendar_reminder.created":
      return { text: <>added the calendar reminder {target}</>, icon: CalendarDays, tone: "green" };
    case "calendar_reminder.updated":
      return { text: <>edited the calendar reminder {target}</>, icon: CalendarDays, tone: "brand" };
    case "calendar_reminder.deleted":
      return { text: <>removed the calendar reminder {target}</>, icon: CalendarDays, tone: "red" };
    case "notice.created":
      return { text: <>posted the notice {target}</>, icon: ClipboardList, tone: "green" };
    case "notice.updated":
      return { text: <>edited the notice {target}</>, icon: ClipboardList, tone: "brand" };
    case "notice.deleted":
      return { text: <>removed the notice {target}</>, icon: ClipboardList, tone: "red" };
    case "general_info.renamed":
      return { text: <>renamed the General info box to {target}</>, icon: Pencil, tone: "brand" };
    case "general_info.file_added":
      return { text: <>added {target} to General info</>, icon: Upload, tone: "green" };
    case "general_info.file_replaced":
      return { text: <>replaced {target} in General info</>, icon: Upload, tone: "brand" };
    case "general_info.file_removed":
      return { text: <>removed {target} from General info</>, icon: Trash2, tone: "red" };
    case "hr_document.added":
      return { text: <>added {target} to {hrSectionName(details.section)}</>, icon: Upload, tone: "green" };
    case "hr_document.replaced":
      return { text: <>replaced {target} in {hrSectionName(details.section)}</>, icon: Upload, tone: "brand" };
    case "hr_document.removed":
      return { text: <>removed {target} from {hrSectionName(details.section)}</>, icon: Trash2, tone: "red" };
    case "portal_message.removed":
      return { text: <>removed a shared chat message from {target}</>, icon: Trash2, tone: "red" };
    case "superadmin.setup":
      return { text: <>set up the live superadmin account {target}</>, icon: ShieldCheck, tone: "amber" };
    default:
      return { text: <>{entry.action}{entry.targetLabel && <> · {target}</>}</>, icon: UserRound, tone: "gray" };
  }
}

const dayLabel = (date: Date) => isToday(date) ? "Today" : isYesterday(date) ? "Yesterday" : format(date, "EEEE, d MMMM yyyy");

// Superadmin Portal → Activity log: every change, who made it and when.
export function ActivityLog() {
  const { toast } = useToast();
  const params = { limit: PAGE_SIZE };
  const { data, isLoading } = useListAuditLog(params, {
    query: { queryKey: getListAuditLogQueryKey(params), refetchInterval: 30_000 },
  });
  const [older, setOlder] = useState<AuditEntry[]>([]);
  const [olderLoaded, setOlderLoaded] = useState(false);
  const [olderDone, setOlderDone] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [query, setQuery] = useState("");

  // The first page refreshes on its own; older pages are kept as they're loaded.
  const entries = useMemo(() => {
    const byId = new Map<number, AuditEntry>();
    for (const entry of [...(data?.entries ?? []), ...older]) byId.set(entry.id, entry);
    return [...byId.values()].sort((a, b) => b.id - a.id);
  }, [data, older]);
  const hasMore = olderLoaded ? !olderDone : !!data?.nextCursor;

  const loadMore = async () => {
    const oldest = entries[entries.length - 1];
    if (!oldest) return;
    setLoadingMore(true);
    try {
      const page = await listAuditLog({ limit: PAGE_SIZE, before: oldest.id });
      setOlder(current => [...current, ...page.entries]);
      setOlderLoaded(true);
      setOlderDone(!page.nextCursor);
    } catch (err: any) {
      toast({ title: "Could not load older activity", description: err.message, variant: "destructive" });
    } finally {
      setLoadingMore(false);
    }
  };

  const groups = useMemo(() => {
    const search = query.trim().toLowerCase();
    const result: { label: string; items: AuditEntry[] }[] = [];
    for (const entry of entries) {
      const haystack = `${entry.actorName} ${entry.actorEmail ?? ""} ${entry.action} ${entry.targetLabel ?? ""} ${JSON.stringify(entry.details)}`.toLowerCase();
      if (search && !haystack.includes(search)) continue;
      const label = dayLabel(new Date(entry.createdAt));
      const group = result[result.length - 1];
      if (group?.label === label) group.items.push(entry);
      else result.push({ label, items: [entry] });
    }
    return result;
  }, [entries, query]);

  return (
    <Card>
      <CardHeader className="gap-4 sm:flex-row sm:items-start sm:justify-between sm:space-y-0">
        <div className="space-y-1.5">
          <CardTitle>Activity log</CardTitle>
          <CardDescription>Every change made in Lenog PORTAL: who made it, what changed and when.</CardDescription>
        </div>
        <div className="relative sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <Input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search people, systems, actions" className="pl-9" aria-label="Search activity" />
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="space-y-4">
            {[0, 1, 2, 3].map(index => (
              <div key={index} className="flex items-center gap-3">
                <div className="h-9 w-9 animate-pulse rounded-full bg-gray-100" />
                <div className="h-3 flex-1 animate-pulse rounded bg-gray-100" />
              </div>
            ))}
          </div>
        ) : groups.length === 0 ? (
          <p className="py-10 text-center text-sm text-gray-500">{query ? "No activity matches your search." : "No activity has been recorded yet."}</p>
        ) : (
          <div className="space-y-6">
            {groups.map(group => (
              <section key={group.label}>
                <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-gray-400">{group.label}</h3>
                <ol className="relative space-y-1 before:absolute before:bottom-3 before:left-[17px] before:top-3 before:w-px before:bg-gray-100">
                  {group.items.map((entry, index) => {
                    const { text, icon: Icon, tone, extra } = describe(entry);
                    const date = new Date(entry.createdAt);
                    return (
                      <motion.li
                        key={entry.id}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.3, delay: Math.min(index, 10) * 0.02, ease }}
                        className="relative flex gap-3 rounded-xl px-1 py-2 transition-colors hover:bg-gray-50"
                      >
                        <div className={`relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ring-4 ring-white ${tones[tone]}`}>
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1 pt-1.5">
                          <p className="text-sm text-gray-600">
                            <span className="inline-flex items-center gap-1.5 align-middle">
                              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-gray-100 text-[9px] font-semibold text-gray-600" aria-hidden>
                                {initials(entry.actorName)}
                              </span>
                              <Strong>{entry.actorName}</Strong>
                            </span>{" "}
                            {text}
                          </p>
                          {extra && <div>{extra}</div>}
                        </div>
                        <time
                          dateTime={entry.createdAt}
                          title={format(date, "d MMM yyyy, HH:mm:ss")}
                          className="shrink-0 pt-1.5 text-xs text-gray-400"
                        >
                          {isToday(date) ? formatDistanceToNowStrict(date, { addSuffix: true }) : format(date, "HH:mm")}
                        </time>
                      </motion.li>
                    );
                  })}
                </ol>
              </section>
            ))}
            {hasMore && !query && (
              <div className="flex justify-center pt-2">
                <Button variant="outline" onClick={loadMore} disabled={loadingMore}>
                  {loadingMore ? "Loading..." : "Load older activity"}
                </Button>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
