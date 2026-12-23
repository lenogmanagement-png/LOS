import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { format, parseISO, startOfMonth } from "date-fns";
import { CalendarDays, Maximize2, Plus } from "lucide-react";
import { labelDayButton } from "react-day-picker";
import {
  createCalendarReminder, deleteCalendarReminder, getListCalendarRemindersQueryKey,
  updateCalendarReminder, useListCalendarReminders,
  type CalendarReminder, type CalendarReminderInput,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const dateKey = (date: Date) => format(date, "yyyy-MM-dd");
const includesDate = (reminder: CalendarReminder, date: string) =>
  reminder.startDate <= date && date <= reminder.endDate;

function dateLabel(reminder: CalendarReminder) {
  const start = format(parseISO(reminder.startDate), "d MMM yyyy");
  return reminder.startDate === reminder.endDate ? start : `${start} – ${format(parseISO(reminder.endDate), "d MMM yyyy")}`;
}

export function SharedCalendar({ canManage, standalone = false }: { canManage: boolean; standalone?: boolean }) {
  const queryClient = useQueryClient();
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Date>();
  const [editor, setEditor] = useState<"new" | CalendarReminder | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<number>();
  const [notice, setNotice] = useState("");
  const today = new Date();
  const params = { month: format(month, "yyyy-MM") };
  const selectedDate = selected && dateKey(selected);
  const defaultStartDate = selectedDate ?? dateKey(params.month === format(today, "yyyy-MM") ? today : month);
  const query = useListCalendarReminders(params, {
    query: { queryKey: getListCalendarRemindersQueryKey(params), refetchInterval: 30_000 },
  });
  const reminders = query.data ?? [];
  const hasReminder = (day: Date) => {
    const date = dateKey(day);
    return reminders.some(reminder => includesDate(reminder, date));
  };
  const visible = selectedDate ? reminders.filter(reminder => includesDate(reminder, selectedDate)) : reminders;
  const save = useMutation({
    mutationFn: ({ id, values }: { id?: number; values: CalendarReminderInput }) =>
      id === undefined ? createCalendarReminder(values) : updateCalendarReminder(id, values),
    onSuccess: (reminder, { id }) => {
      setMonth(startOfMonth(parseISO(reminder.startDate)));
      setSelected(undefined);
      setEditor(null);
      setNotice(id === undefined ? "Reminder added." : "Reminder updated.");
      return queryClient.invalidateQueries({ queryKey: getListCalendarRemindersQueryKey() });
    },
  });
  const remove = useMutation({
    mutationFn: (id: number) => deleteCalendarReminder(id),
    onSuccess: () => {
      setConfirmDelete(undefined);
      setNotice("Reminder removed.");
      return queryClient.invalidateQueries({ queryKey: getListCalendarRemindersQueryKey() });
    },
  });
  const busy = save.isPending || remove.isPending;

  function changeMonth(next: Date) {
    setMonth(next);
    setSelected(undefined);
  }

  function changeOpen(next: boolean) {
    setOpen(next);
    if (!next) {
      setSelected(undefined);
      setEditor(null);
      setConfirmDelete(undefined);
      setNotice("");
      save.reset();
      remove.reset();
    }
  }

  function edit(reminder: "new" | CalendarReminder) {
    save.reset();
    remove.reset();
    setNotice("");
    setConfirmDelete(undefined);
    setEditor(reminder);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || !canManage || busy) return;
    const data = new FormData(event.currentTarget);
    const startDate = String(data.get("startDate"));
    save.mutate({
      id: editor === "new" ? undefined : editor.id,
      values: {
        title: String(data.get("title")),
        details: String(data.get("details")),
        startDate,
        endDate: String(data.get("endDate") || startDate),
      },
    });
  }

  function monthGrid(expanded: boolean) {
    return (
      <Calendar
        mode="single"
        month={month}
        onMonthChange={changeMonth}
        selected={expanded ? selected : undefined}
        onSelect={day => {
          setSelected(day);
          if (!expanded && day) setOpen(true);
        }}
        showOutsideDays={false}
        fixedWeeks={expanded}
        modifiers={{ reminder: hasReminder }}
        modifiersClassNames={{
          reminder: "[&_button]:font-semibold [&_button]:after:absolute [&_button]:after:bottom-1 [&_button]:after:size-1 [&_button]:after:rounded-full [&_button]:after:bg-current",
        }}
        labels={{ labelDayButton: (day, modifiers, options, dateLib) =>
          labelDayButton(day, modifiers, options, dateLib) + (modifiers.reminder ? ", has reminders" : "") }}
        className="w-full bg-white p-0"
        classNames={{
          root: "w-full",
          button_previous: "inline-flex size-8 items-center justify-center rounded-md hover:bg-gray-100 aria-disabled:opacity-50",
          button_next: "inline-flex size-8 items-center justify-center rounded-md hover:bg-gray-100 aria-disabled:opacity-50",
        }}
      />
    );
  }

  const queryStatus = query.isPending ? (
    <p className="text-xs text-gray-500" role="status">Loading reminders…</p>
  ) : query.isError ? (
    <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600" role="status">
      Couldn’t load reminders.
      <Button type="button" size="sm" variant="outline" onClick={() => void query.refetch()}>Retry</Button>
    </div>
  ) : null;

  const monthAndReminders = (
    <div className="grid min-w-0 gap-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <div className="min-w-0 self-start">{monthGrid(true)}</div>
      <div className="min-w-0 border-t border-gray-200 pt-4 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-5">
        {canManage && editor ? (
          <form key={editor === "new" ? "new" : editor.id} onSubmit={submit} className="space-y-3">
            <h3 className="text-sm font-semibold">{editor === "new" ? "New reminder" : "Edit reminder"}</h3>
            <div className="space-y-1">
              <Label htmlFor="calendar-title">Title</Label>
              <Input id="calendar-title" name="title" required maxLength={120} defaultValue={editor === "new" ? "" : editor.title} />
            </div>
            <div className="grid gap-3 min-[430px]:grid-cols-2">
              <div className="min-w-0 space-y-1">
                <Label htmlFor="calendar-start">Start date</Label>
                <Input id="calendar-start" name="startDate" type="date" required min="0001-01-01" max="9999-12-31"
                  defaultValue={editor === "new" ? defaultStartDate : editor.startDate} />
              </div>
              <div className="min-w-0 space-y-1">
                <Label htmlFor="calendar-end">End date <span className="font-normal text-gray-500">(optional)</span></Label>
                <Input id="calendar-end" name="endDate" type="date" min="0001-01-01" max="9999-12-31"
                  defaultValue={editor !== "new" && editor.endDate !== editor.startDate ? editor.endDate : ""} />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="calendar-details">Details <span className="font-normal text-gray-500">(optional)</span></Label>
              <Textarea id="calendar-details" name="details" rows={3} maxLength={1000} defaultValue={editor === "new" ? "" : editor.details} />
            </div>
            {save.isError && <p role="alert" className="text-sm text-red-700">{save.error.message}</p>}
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={busy}>{save.isPending ? "Saving…" : "Save reminder"}</Button>
              <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setEditor(null)}>Cancel</Button>
            </div>
          </form>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">{format(selected ?? month, selected ? "d MMMM yyyy" : "MMMM yyyy")}</h3>
              {canManage && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => edit("new")}><Plus aria-hidden /> Add reminder</Button>}
            </div>
            {selected && <Button type="button" variant="ghost" size="sm" className="mb-2" onClick={() => setSelected(undefined)}>Show all month reminders</Button>}
            <p role="status" className="text-sm text-[#0D7259] empty:hidden">{notice}</p>
            {queryStatus}
            {!queryStatus && visible.length === 0 && <p className="text-sm text-gray-500">No reminders for this {selected ? "day" : "month"}.</p>}
            <ul className="space-y-2">
              {visible.map(reminder => (
                <li key={reminder.id} className="rounded-lg border border-gray-200 p-3">
                  <p className="text-xs text-[#0D7259]">{dateLabel(reminder)}</p>
                  <h4 className="mt-1 text-sm font-semibold break-words">{reminder.title}</h4>
                  {reminder.details && <p className="mt-1 text-sm whitespace-pre-wrap break-words text-gray-600">{reminder.details}</p>}
                  {canManage && (
                    <div className="mt-2 flex flex-wrap items-center gap-1">
                      {confirmDelete === reminder.id ? (
                        <>
                          <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={() => { setNotice(""); remove.mutate(reminder.id); }}>
                            {remove.isPending ? "Removing…" : "Confirm removal"}
                          </Button>
                          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => { setConfirmDelete(undefined); remove.reset(); }}>Cancel</Button>
                          {remove.isError && <p role="alert" className="w-full text-sm text-red-700">{remove.error.message}</p>}
                        </>
                      ) : (
                        <>
                          <Button type="button" size="sm" variant="ghost" disabled={busy} aria-label={`Edit ${reminder.title}`} onClick={() => edit(reminder)}>Edit</Button>
                          <Button type="button" size="sm" variant="ghost" disabled={busy} aria-label={`Remove ${reminder.title}`} onClick={() => { remove.reset(); setConfirmDelete(reminder.id); }}>Remove</Button>
                        </>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );

  if (standalone) {
    return <section aria-label="Shared calendar" className="portal-surface max-w-5xl p-4 sm:p-5">
      {monthAndReminders}
    </section>;
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <section aria-labelledby="shared-calendar-heading" className="portal-surface p-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 id="shared-calendar-heading" className="flex items-center gap-2 text-sm font-semibold text-gray-900">
            <CalendarDays className="size-4 text-[#0D7259]" aria-hidden /> Shared calendar
          </h2>
          <DialogTrigger asChild>
            <Button type="button" variant="ghost" size="sm" className="h-8 text-[#0D7259]" aria-label="Expand shared calendar">
              <Maximize2 className="size-4" aria-hidden /> Expand
            </Button>
          </DialogTrigger>
        </div>
        {monthGrid(false)}
        <div className="mt-2 border-t border-gray-100 pt-2">
          {queryStatus ?? <p className="text-xs text-gray-500">
            {reminders.length === 1 ? "1 reminder this month" : `${reminders.length} reminders this month`}
          </p>}
        </div>
      </section>
      <DialogContent className="w-[calc(100%-2rem)] max-w-3xl rounded-xl bg-white">
        <div className="space-y-1.5 pr-7">
          <DialogTitle>Shared calendar</DialogTitle>
          <DialogDescription>Reminders for everyone in the portal.</DialogDescription>
        </div>
        {monthAndReminders}
      </DialogContent>
    </Dialog>
  );
}
