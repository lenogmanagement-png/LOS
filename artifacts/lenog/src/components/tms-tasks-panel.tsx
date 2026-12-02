import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowUpRight, CheckCircle2, ListTodo, RefreshCw } from "lucide-react";
import {
  getGetMyTmsTasksQueryKey,
  getMyTmsTasks,
  useGetMyTmsTasks,
  type TmsTask,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";

// Home page card: the signed-in person's open TMS tasks (they are PIC; done, completed and parking
// lot excluded), read live from TMS by the server. Hidden for people without TMS access.
export const NEAR_DUE_DAYS = 3;
export const MAX_ROWS = 8;
const REFRESH_MS = 5 * 60_000;

/** Whole calendar days from today to the due date in local time (negative = overdue). Same rule as TMS. */
export function daysUntilDue(dueDate: string, now = new Date()) {
  const due = new Date(dueDate);
  const a = Date.UTC(due.getFullYear(), due.getMonth(), due.getDate());
  const b = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((a - b) / 86_400_000);
}

export function dueLabel(dueDate: string | null, now = new Date()): { text: string; tone: "overdue" | "soon" | "later" | "none" } {
  if (!dueDate) return { text: "No due date", tone: "none" };
  const days = daysUntilDue(dueDate, now);
  if (days < 0) return { text: `${-days} day${days === -1 ? "" : "s"} overdue`, tone: "overdue" };
  if (days === 0) return { text: "Due today", tone: "soon" };
  if (days <= NEAR_DUE_DAYS) return { text: `Due in ${days} day${days === 1 ? "" : "s"}`, tone: "soon" };
  return { text: `Due ${new Date(dueDate).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`, tone: "later" };
}

const toneClass = {
  overdue: "text-red-600",
  soon: "text-amber-600",
  later: "text-gray-500",
  none: "text-gray-400",
} as const;

const priorityClass: Record<string, string> = {
  high: "bg-red-50 text-red-700",
  medium: "bg-amber-50 text-amber-700",
  low: "bg-gray-100 text-gray-600",
};

const statusLabel = (task: TmsTask) => {
  const value = task.currentStatus || task.status;
  return value === "in_progress" ? "In progress" : value === "todo" ? "To do" : value.replaceAll("_", " ");
};

function TaskRow({ task }: { task: TmsTask }) {
  const due = dueLabel(task.dueDate);
  return (
    <li>
      <a
        href={task.url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Open in TMS: ${task.title}`}
        className="group block rounded-lg px-2 py-2 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
      >
        <div className="flex items-start justify-between gap-2">
          <span className="min-w-0 break-words text-sm font-medium text-gray-900 group-hover:text-primary">{task.title}</span>
          <span className={`shrink-0 whitespace-nowrap text-xs font-semibold ${toneClass[due.tone]}`}>{due.text}</span>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-500">
          <span className={`rounded-full px-1.5 py-0.5 text-[11px] font-medium capitalize ${priorityClass[task.priority] ?? priorityClass.low}`}>{task.priority}</span>
          <span>{statusLabel(task)}</span>
          {task.department && <span className="truncate">· {task.department}</span>}
          {task.parentTitle && <span className="w-full truncate">Subtask of {task.parentTitle}</span>}
        </div>
      </a>
    </li>
  );
}

export function TmsTasksPanel() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useGetMyTmsTasks(undefined, {
    query: { queryKey: getGetMyTmsTasksQueryKey(), refetchInterval: REFRESH_MS, refetchOnWindowFocus: true },
  });
  const [retrying, setRetrying] = useState(false);

  const retry = async () => {
    setRetrying(true);
    try {
      queryClient.setQueryData(getGetMyTmsTasksQueryKey(), await getMyTmsTasks({ refresh: "1" }));
    } catch {
      // The card keeps its current message; the next refresh tries again.
    } finally {
      setRetrying(false);
    }
  };

  if (!isLoading && (!data || data.state === "hidden")) return null;

  const items = data?.state === "ok" ? data.items ?? [] : [];
  const total = data?.state === "ok" ? data.total ?? items.length : 0;
  const overdue = items.filter(task => task.dueDate && daysUntilDue(task.dueDate) < 0).length;
  const soon = items.filter(task => task.dueDate && daysUntilDue(task.dueDate) >= 0 && daysUntilDue(task.dueDate) <= NEAR_DUE_DAYS).length;
  const shown = items.slice(0, MAX_ROWS);
  const more = total - shown.length;

  return (
    <section aria-labelledby="tms-tasks-heading" className="portal-surface p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 id="tms-tasks-heading" className="flex items-center gap-2 text-sm font-semibold text-gray-900">
          <ListTodo className="h-4 w-4 text-primary" aria-hidden />
          My TMS tasks
        </h2>
        {data?.state === "ok" && (
          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">{total} open</span>
        )}
      </div>

      {isLoading ? (
        <div className="mt-4 space-y-3" role="status" aria-label="Loading TMS tasks">
          {[0, 1, 2].map(index => <div key={index} className="h-9 animate-pulse rounded bg-gray-100" />)}
        </div>
      ) : data?.state === "unavailable" ? (
        <div className="mt-3 flex flex-col items-start gap-2 text-sm text-gray-600" role="alert">
          <p className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-500" aria-hidden />TMS tasks are unavailable right now.</p>
          <Button variant="outline" size="sm" onClick={() => void retry()} disabled={retrying}>
            <RefreshCw className={`h-3.5 w-3.5 ${retrying ? "animate-spin" : ""}`} aria-hidden />Retry
          </Button>
        </div>
      ) : data?.state === "unlinked" ? (
        <p className="mt-3 text-sm text-gray-600">
          No TMS tasks yet. <a className="font-medium text-primary underline-offset-2 hover:underline" href={data.openUrl} target="_blank" rel="noopener noreferrer">Open TMS once</a> to link your account.
        </p>
      ) : data?.state === "ok" && total === 0 ? (
        <p className="mt-3 flex items-center gap-2 text-sm text-gray-600"><CheckCircle2 className="h-4 w-4 text-emerald-500" aria-hidden />You're all caught up.</p>
      ) : data?.state === "ok" ? (
        <>
          <p className="mt-1 text-xs text-gray-500">
            {overdue > 0 && <span className="font-semibold text-red-600">{overdue} overdue</span>}
            {overdue > 0 && soon > 0 && " · "}
            {soon > 0 && <span className="font-semibold text-amber-600">{soon} due within {NEAR_DUE_DAYS} days</span>}
          </p>
          <ul className="mt-2 -mx-2 divide-y divide-gray-100">
            {shown.map(task => <TaskRow key={task.id} task={task} />)}
          </ul>
          {more > 0 && <p className="mt-1 px-0 text-xs text-gray-500">and {more} more in TMS</p>}
        </>
      ) : null}

      {data && data.state !== "hidden" && data.openUrl && (
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-gray-100 pt-2 text-xs text-gray-500">
          <span>
            {data.state === "ok" && data.fetchedAt && (
              <>{data.stale ? "TMS is not answering. Showing tasks as of " : "Updated "}{new Date(data.fetchedAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</>
            )}
          </span>
          <a href={data.openUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
            View all in TMS<ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
          </a>
        </div>
      )}
    </section>
  );
}
