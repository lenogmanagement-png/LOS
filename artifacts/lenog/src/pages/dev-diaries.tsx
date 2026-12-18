import { useMemo, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BookOpenCheck, CalendarDays, EyeOff, Lightbulb, Pencil, Plus, Search, Sparkles, Ticket, Wrench } from "lucide-react";
import {
  createDevDiary,
  deleteDevDiary,
  getListDevDiariesQueryKey,
  getListManagedDevDiariesQueryKey,
  updateDevDiary,
  useListDevDiaries,
  useListManagedDevDiaries,
  type DevDiaryEntry,
  type DevDiaryInput,
  type DevDiaryKind,
  type DevDiarySystem,
  type ManagedDevDiaryEntry,
} from "@workspace/api-client-react";
import { AccountLayout } from "@/components/account-layout";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { canManageAnnouncements } from "@/lib/roles";
import { cn } from "@/lib/utils";
import {
  formatDay, formatMonth, groupByMonth, kindClass, kindLabels, matchesSearch, matchesSystem,
  monthKey, parseTicketRefs, systemLabels, systemOrder, todayInMalaysia,
} from "@/lib/dev-diaries";

type Entry = DevDiaryEntry & Partial<Pick<ManagedDevDiaryEntry, "visible" | "sourceKey" | "editedByName">>;

export default function DevDiariesPage() {
  return (
    <AccountLayout
      eyebrow="Lenog PORTAL"
      title="Max Dev Diaries"
      description="Every improvement to Lenog's systems as it goes live: what changed, and how it helps your work."
    >
      {profile => <DevDiaries canManage={canManageAnnouncements(profile)} />}
    </AccountLayout>
  );
}

const kindIcon = { new: Sparkles, improvement: Lightbulb, fix: Wrench } as const;

function DevDiaries({ canManage }: { canManage: boolean }) {
  // Managers read the full list (hidden entries included); everyone else reads live entries only.
  const publicList = useListDevDiaries({ query: { queryKey: getListDevDiariesQueryKey(), enabled: !canManage, staleTime: 60_000 } });
  const managedList = useListManagedDevDiaries({ query: { queryKey: getListManagedDevDiariesQueryKey(), enabled: canManage, staleTime: 60_000 } });
  const list = canManage ? managedList : publicList;
  const all: Entry[] = useMemo(() => (Array.isArray(list.data?.entries) ? list.data.entries : []), [list.data]);

  const [system, setSystem] = useState<DevDiarySystem | "any">("any");
  const [kind, setKind] = useState<DevDiaryKind | "any">("any");
  const [query, setQuery] = useState("");
  const [showHidden, setShowHidden] = useState(false);
  const [editor, setEditor] = useState<Entry | "new" | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);

  const visible = useMemo(() => all.filter(entry => entry.visible !== false), [all]);
  const hiddenCount = all.length - visible.length;
  const shown = useMemo(() => (showHidden ? all : visible)
    .filter(entry => matchesSystem(entry, system) && (kind === "any" || entry.kind === kind) && matchesSearch(entry, query)),
  [all, visible, showHidden, system, kind, query]);
  const groups = useMemo(() => groupByMonth(shown), [shown]);

  const thisMonth = monthKey(todayInMalaysia());
  const stats = {
    total: visible.length,
    month: visible.filter(entry => monthKey(entry.deliveredOn) === thisMonth).length,
    systems: new Set(visible.map(entry => entry.system).filter(code => code !== "all")).size,
    tickets: new Set(visible.flatMap(entry => entry.ticketRefs)).size,
  };
  const systemsPresent = systemOrder.filter(code => code !== "all" && all.some(entry => entry.system === code));
  const filtered = system !== "any" || kind !== "any" || query.trim() !== "";

  function openEditor(event: MouseEvent<HTMLButtonElement>, entry: Entry | "new") {
    trigger.current = event.currentTarget;
    setEditor(entry);
  }

  return (
    <div className="space-y-5">
      <section aria-label="Diary summary" className="portal-surface overflow-hidden">
        <div className="grid gap-4 bg-gradient-to-br from-[#0D7259] to-[#0a5a46] p-5 text-white sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
          <div className="flex items-start gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/15"><BookOpenCheck className="size-6" aria-hidden /></span>
            <div>
              <p className="text-base font-semibold">What we built and fixed, in plain words</p>
              <p className="mt-1 max-w-2xl text-sm text-white/85">
                Requests closed through Ticketing and work from the development team appear here automatically once they go live.
                Something missing or not working as you expect? Raise a ticket in the Admin System.
              </p>
            </div>
          </div>
          {canManage && (
            <Button type="button" variant="secondary" className="justify-self-start sm:justify-self-end" aria-haspopup="dialog"
              onClick={event => openEditor(event, "new")}>
              <Plus aria-hidden /> Add entry
            </Button>
          )}
        </div>
        <dl className="grid grid-cols-2 divide-gray-100 sm:grid-cols-4 sm:divide-x">
          <Stat label="Updates delivered" value={stats.total} />
          <Stat label="This month" value={stats.month} />
          <Stat label="Systems improved" value={stats.systems} />
          <Stat label="Tickets resolved" value={stats.tickets} />
        </dl>
      </section>

      <div role="search" aria-label="Filter the diary" className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative min-w-0 sm:w-72">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-gray-400" aria-hidden />
          <Input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search the diary" aria-label="Search the diary" className="pl-8" />
        </div>
        <Select value={system} onValueChange={value => setSystem(value as DevDiarySystem | "any")}>
          <SelectTrigger className="sm:w-60" aria-label="System"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="any">All systems</SelectItem>
            {systemsPresent.map(code => <SelectItem key={code} value={code}>{systemLabels[code]}</SelectItem>)}
          </SelectContent>
        </Select>
        <div role="group" aria-label="Type of change" className="flex flex-wrap gap-1">
          {(["any", "new", "improvement", "fix"] as const).map(value => (
            <Button key={value} type="button" size="sm" variant={kind === value ? "default" : "outline"} aria-pressed={kind === value}
              onClick={() => setKind(value)}>
              {value === "any" ? "All types" : kindLabels[value]}
            </Button>
          ))}
        </div>
        {canManage && hiddenCount > 0 && (
          <label className="flex items-center gap-2 text-sm text-gray-700 sm:ml-auto">
            <input type="checkbox" className="size-4 accent-[#0D7259]" checked={showHidden} onChange={event => setShowHidden(event.target.checked)} />
            Show {hiddenCount} hidden
          </label>
        )}
      </div>

      {list.isPending && <p className="text-sm text-gray-500" role="status">Loading the diary…</p>}
      {list.isError && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-gray-600" role="alert">
          Couldn’t load the diary. <Button type="button" size="sm" variant="outline" onClick={() => void list.refetch()}>Retry</Button>
        </div>
      )}
      {list.isSuccess && shown.length === 0 && (
        <div className="portal-surface border-dashed px-6 py-10 text-center text-sm text-gray-500">
          {filtered ? "No updates match these filters." : "No updates yet. The first ones will appear here once they go live."}
        </div>
      )}

      <div className="space-y-6">
        {groups.map(group => (
          <section key={group.key} aria-labelledby={`month-${group.key}`}>
            <h2 id={`month-${group.key}`} className="mb-2 flex items-baseline gap-2 text-sm font-semibold text-gray-900">
              <CalendarDays className="size-4 self-center text-[#0D7259]" aria-hidden />
              {formatMonth(group.key)}
              <span className="text-xs font-normal text-gray-500">{group.entries.length} update{group.entries.length === 1 ? "" : "s"}</span>
            </h2>
            <ol className="relative space-y-3 border-l-2 border-[#0D7259]/15 pl-4 sm:pl-5">
              {group.entries.map(entry => (
                <DiaryCard key={entry.id} entry={entry} canManage={canManage} onEdit={event => openEditor(event, entry)} />
              ))}
            </ol>
          </section>
        ))}
      </div>

      {canManage && (
        <DiaryEditor
          entry={editor}
          onClose={() => setEditor(null)}
          returnFocus={() => trigger.current?.isConnected && trigger.current.focus()}
        />
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="px-5 py-3">
      <dt className="text-xs text-gray-500">{label}</dt>
      <dd className="text-xl font-bold text-gray-900">{value}</dd>
    </div>
  );
}

function DiaryCard({ entry, canManage, onEdit }: { entry: Entry; canManage: boolean; onEdit: (event: MouseEvent<HTMLButtonElement>) => void }) {
  const Icon = kindIcon[entry.kind];
  const hidden = entry.visible === false;
  return (
    <li className="relative">
      <span className="absolute -left-[1.4rem] top-4 size-2.5 rounded-full border-2 border-white bg-[#0D7259] ring-2 ring-[#0D7259]/20 sm:-left-[1.65rem]" aria-hidden />
      <article className={cn("portal-surface p-4", hidden && "border-dashed opacity-70")} aria-label={entry.title}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ring-1", kindClass[entry.kind])}>
            <Icon className="size-3" aria-hidden /> {kindLabels[entry.kind]}
          </span>
          <span className="rounded-full bg-gray-100 px-2 py-0.5 font-medium text-gray-700">{systemLabels[entry.system]}</span>
          <time dateTime={entry.deliveredOn} className="text-gray-500">{formatDay(entry.deliveredOn)}</time>
          {hidden && <span className="inline-flex items-center gap-1 rounded-full bg-gray-800 px-2 py-0.5 font-medium text-white"><EyeOff className="size-3" aria-hidden />Hidden</span>}
          {canManage && (
            <Button type="button" variant="ghost" size="icon" className="ml-auto size-7 text-gray-500" aria-haspopup="dialog"
              aria-label={`Edit diary entry: ${entry.title}`} onClick={onEdit}>
              <Pencil className="size-3.5" aria-hidden />
            </Button>
          )}
        </div>
        <h3 className="mt-2 text-[15px] font-bold leading-snug break-words text-gray-900">{entry.title}</h3>
        <p className="mt-1 text-sm whitespace-pre-wrap break-words text-gray-700">{entry.summary}</p>
        {entry.benefit && (
          <div className="mt-3 rounded-lg bg-[#0D7259]/[0.06] px-3 py-2">
            <p className="text-xs font-semibold text-[#0D7259]">How it helps</p>
            <p className="mt-0.5 text-sm whitespace-pre-wrap break-words text-gray-800">{entry.benefit}</p>
          </div>
        )}
        {(entry.ticketRefs.length > 0 || entry.requestedBy) && (
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
            {entry.ticketRefs.length > 0 && (
              <span className="inline-flex items-center gap-1"><Ticket className="size-3.5" aria-hidden />
                Ticket{entry.ticketRefs.length === 1 ? "" : "s"} {entry.ticketRefs.join(", ")}
              </span>
            )}
            {entry.requestedBy && <span>Requested by {entry.requestedBy}</span>}
          </p>
        )}
      </article>
    </li>
  );
}

type Change =
  | { kind: "create"; values: DevDiaryInput }
  | { kind: "edit"; id: number; values: DevDiaryInput }
  | { kind: "remove"; id: number };
const done = { create: "Diary entry added", edit: "Diary entry saved", remove: "Diary entry removed" };

function DiaryEditor({ entry, onClose, returnFocus }: { entry: Entry | "new" | null; onClose: () => void; returnFocus: () => void }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const change = useMutation({
    mutationFn: async (action: Change) => {
      if (action.kind === "create") await createDevDiary(action.values);
      else if (action.kind === "edit") await updateDevDiary(action.id, action.values);
      else await deleteDevDiary(action.id);
    },
    onSuccess: async (_result, action) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: getListManagedDevDiariesQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getListDevDiariesQueryKey() }),
      ]);
      close();
      toast({ title: done[action.kind] });
    },
  });
  const existing = entry && entry !== "new" ? entry : undefined;
  const manual = existing?.sourceKey?.startsWith("manual:") ?? true;

  function close() {
    setConfirmRemoval(false);
    change.reset();
    onClose();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!entry || confirmRemoval || change.isPending) return;
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const values: DevDiaryInput = {
      title: text("title"),
      summary: text("summary"),
      benefit: text("benefit"),
      system: text("system") as DevDiarySystem,
      kind: text("kind") as DevDiaryKind,
      deliveredOn: text("deliveredOn"),
      ticketRefs: parseTicketRefs(text("ticketRefs")),
      requestedBy: text("requestedBy") || null,
      visible: form.get("visible") === "on",
    };
    change.mutate(existing ? { kind: "edit", id: existing.id, values } : { kind: "create", values });
  }

  return (
    <Dialog open={entry !== null} onOpenChange={open => { if (!open && !change.isPending) close(); }}>
      {entry && (
        <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-xl sm:max-w-xl"
          onCloseAutoFocus={event => { event.preventDefault(); returnFocus(); }}>
          <div className="space-y-1.5 pr-7">
            <DialogTitle>{existing ? "Edit diary entry" : "Add diary entry"}</DialogTitle>
            <DialogDescription>
              Write for staff, not developers: what changed, and how it helps their work. Use a department, not a person's name.
              {existing && !manual && " Once you edit the wording, the automatic updates leave this entry alone."}
            </DialogDescription>
          </div>
          <form onSubmit={submit} className="space-y-3">
            <Field id="diary-title" label="Title">
              <Input id="diary-title" name="title" maxLength={120} required defaultValue={existing?.title} />
            </Field>
            <Field id="diary-summary" label="What changed">
              <Textarea id="diary-summary" name="summary" rows={3} maxLength={600} required defaultValue={existing?.summary} />
            </Field>
            <Field id="diary-benefit" label="How it helps">
              <Textarea id="diary-benefit" name="benefit" rows={3} maxLength={1200} defaultValue={existing?.benefit} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field id="diary-system" label="System">
                <select id="diary-system" name="system" required defaultValue={existing?.system ?? "los"} className={selectClass}>
                  {systemOrder.map(code => <option key={code} value={code}>{systemLabels[code]}</option>)}
                </select>
              </Field>
              <Field id="diary-kind" label="Type">
                <select id="diary-kind" name="kind" required defaultValue={existing?.kind ?? "improvement"} className={selectClass}>
                  {(Object.keys(kindLabels) as DevDiaryKind[]).map(code => <option key={code} value={code}>{kindLabels[code]}</option>)}
                </select>
              </Field>
              <Field id="diary-date" label="Went live on">
                <Input id="diary-date" name="deliveredOn" type="date" required defaultValue={existing?.deliveredOn ?? todayInMalaysia()} />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="diary-tickets" label="Ticket numbers (optional)">
                <Input id="diary-tickets" name="ticketRefs" placeholder="#76, #77" defaultValue={existing?.ticketRefs.join(", ")} />
              </Field>
              <Field id="diary-requested" label="Requested by department (optional)">
                <Input id="diary-requested" name="requestedBy" maxLength={80} placeholder="HR" defaultValue={existing?.requestedBy ?? ""} />
              </Field>
            </div>
            <label className="flex items-center gap-2 text-sm text-gray-800">
              <input type="checkbox" name="visible" className="size-4 accent-[#0D7259]" defaultChecked={existing?.visible ?? true} />
              Show to staff
            </label>
            {existing?.editedByName && <p className="text-xs text-gray-500">Last edited by {existing.editedByName}.</p>}
            {change.isError && <p className="text-sm text-red-700" role="alert">{change.error.message}</p>}
            {confirmRemoval && existing ? (
              <div className="space-y-2 rounded-lg border border-red-200 p-3">
                <p className="text-sm">Delete this entry for good?</p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="destructive" disabled={change.isPending}
                    onClick={() => change.mutate({ kind: "remove", id: existing.id })}>
                    {change.isPending ? "Deleting…" : "Confirm delete"}
                  </Button>
                  <Button type="button" size="sm" variant="outline" disabled={change.isPending} onClick={() => setConfirmRemoval(false)}>Keep it</Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <Button type="submit" size="sm" disabled={change.isPending}>{change.isPending ? "Saving…" : existing ? "Save changes" : "Add entry"}</Button>
                <Button type="button" size="sm" variant="outline" disabled={change.isPending} onClick={close}>Cancel</Button>
                {existing && (manual ? (
                  <Button type="button" size="sm" variant="ghost" className="ml-auto text-red-700" disabled={change.isPending}
                    onClick={() => { change.reset(); setConfirmRemoval(true); }}>Delete entry</Button>
                ) : (
                  <span className="ml-auto text-xs text-gray-500">From a ticket or development work: untick Show to staff to hide it.</span>
                ))}
              </div>
            )}
          </form>
        </DialogContent>
      )}
    </Dialog>
  );
}

const selectClass = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm shadow-xs focus-visible:outline-2 focus-visible:outline-primary";

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}
