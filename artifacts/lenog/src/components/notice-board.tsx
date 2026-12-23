import { useRef, useState, type FormEvent, type MouseEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ClipboardList, Pencil, Plus } from "lucide-react";
import {
  createNotice, deleteNotice, getListNoticesQueryKey, updateNotice, useListNotices,
  type Notice, type NoticeInput,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";

type NoticeChange =
  | { kind: "create"; values: NoticeInput }
  | { kind: "edit"; id: number; values: NoticeInput }
  | { kind: "remove"; id: number };

const queryKey = getListNoticesQueryKey();
const successMessages = { create: "Notice posted", edit: "Notice updated", remove: "Notice removed" };

export function NoticeBoard({ canManage }: { canManage: boolean }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [editor, setEditor] = useState<Notice | "new" | null>(null);
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const addButton = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const { data: notices = [], isPending, isError, refetch } = useListNotices({
    query: { queryKey, refetchInterval: 30_000 },
  });
  const change = useMutation({
    mutationFn: async (action: NoticeChange) => {
      switch (action.kind) {
        case "create": await createNotice(action.values); break;
        case "edit": await updateNotice(action.id, action.values); break;
        case "remove": await deleteNotice(action.id); break;
      }
    },
    onSuccess: async (_result, action) => {
      await queryClient.invalidateQueries({ queryKey });
      closeEditor();
      toast({ title: successMessages[action.kind] });
    },
  });

  function openEditor(event: MouseEvent<HTMLButtonElement>, notice: Notice | "new") {
    trigger.current = event.currentTarget;
    change.reset();
    setConfirmRemoval(false);
    setEditor(notice);
  }

  function closeEditor() {
    setEditor(null);
    setConfirmRemoval(false);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage || !editor || confirmRemoval || change.isPending) return;
    const form = new FormData(event.currentTarget);
    const values = { title: String(form.get("title")).trim(), content: String(form.get("content")).trim() };
    change.mutate(editor === "new" ? { kind: "create", values } : { kind: "edit", id: editor.id, values });
  }

  return (
    <section aria-labelledby="notice-board-heading" className="portal-surface p-4">
      <div className="flex min-h-8 items-center justify-between gap-2">
        <h2 id="notice-board-heading" className="flex items-center gap-2 text-sm font-semibold text-gray-900">
          <ClipboardList className="size-4 text-[#0D7259]" aria-hidden /> Notice Board
        </h2>
        {canManage && (
          <Button ref={addButton} type="button" size="sm" variant="ghost" className="h-8 text-[#0D7259]"
            aria-haspopup="dialog" onClick={event => openEditor(event, "new")}>
            <Plus className="size-4" aria-hidden /> Add notice
          </Button>
        )}
      </div>
      {isPending && <p className="mt-2 text-sm text-gray-500" role="status">Loading notices…</p>}
      {isError && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-gray-600" role="status">
          Couldn’t load notices.
          <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>Retry</Button>
        </div>
      )}
      {!isPending && !isError && notices.length === 0 && <p className="mt-2 text-sm text-gray-500">No notices yet.</p>}
      {notices.length > 0 && (
        <ul className="mt-2 divide-y divide-gray-100">
          {notices.map(notice => (
            <li key={notice.id} className="py-3 first:pt-1 last:pb-0">
              <div className="flex items-start justify-between gap-2">
                <h3 className="min-w-0 text-sm font-bold break-words text-gray-900">{notice.title}</h3>
                {canManage && (
                  <Button type="button" variant="ghost" size="icon" className="-mt-1 size-7 shrink-0 text-gray-500"
                    aria-label={`Edit notice: ${notice.title}`} aria-haspopup="dialog" onClick={event => openEditor(event, notice)}>
                    <Pencil className="size-3.5" aria-hidden />
                  </Button>
                )}
              </div>
              <p className="mt-1 text-sm font-normal whitespace-pre-wrap break-words text-gray-700">{notice.content}</p>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={canManage && editor !== null} onOpenChange={open => { if (!open && !change.isPending) closeEditor(); }}>
        {canManage && editor && (
          <DialogContent className="w-[calc(100%-2rem)] rounded-xl" onCloseAutoFocus={event => {
            event.preventDefault();
            const button = trigger.current?.isConnected ? trigger.current : addButton.current;
            button?.focus();
          }}>
            <div className="space-y-1.5 pr-7">
              <DialogTitle>{editor === "new" ? "Add notice" : "Edit notice"}</DialogTitle>
              <DialogDescription>Notices are visible to everyone in the portal.</DialogDescription>
            </div>
            <form onSubmit={submit} className="space-y-4">
              <div className="space-y-1">
                <Label htmlFor="notice-title">Title</Label>
                <Input id="notice-title" name="title" maxLength={120} required defaultValue={editor === "new" ? "" : editor.title} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="notice-content">Content</Label>
                <Textarea id="notice-content" name="content" rows={5} maxLength={2000} required defaultValue={editor === "new" ? "" : editor.content} />
              </div>
              {change.isError && <p className="text-sm text-red-700" role="alert">{change.error.message}</p>}
              {confirmRemoval && editor !== "new" ? (
                <div className="space-y-2 rounded-lg border border-red-200 p-3">
                  <p className="text-sm">Remove this notice from the board?</p>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" variant="destructive" disabled={change.isPending}
                      onClick={() => change.mutate({ kind: "remove", id: editor.id })}>
                      {change.isPending ? "Removing…" : "Confirm removal"}
                    </Button>
                    <Button type="button" size="sm" variant="outline" disabled={change.isPending}
                      onClick={() => { change.reset(); setConfirmRemoval(false); }}>Cancel removal</Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" size="sm" disabled={change.isPending}>
                    {change.isPending ? "Saving…" : editor === "new" ? "Post notice" : "Save changes"}
                  </Button>
                  <Button type="button" size="sm" variant="outline" disabled={change.isPending} onClick={closeEditor}>Cancel</Button>
                  {editor !== "new" && (
                    <Button type="button" size="sm" variant="ghost" className="ml-auto text-red-700" disabled={change.isPending}
                      onClick={() => { change.reset(); setConfirmRemoval(true); }}>Remove notice</Button>
                  )}
                </div>
              )}
            </form>
          </DialogContent>
        )}
      </Dialog>
    </section>
  );
}
