import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { Send, Trash2 } from "lucide-react";
import {
  getListPortalMessagesQueryKey, listPortalMessages, removePortalMessage, sendPortalMessage,
  type PortalMessage, type PortalMessageInput,
} from "@workspace/api-client-react";
import { AccountLayout } from "@/components/account-layout";
import { OnlinePanel } from "@/components/online-panel";
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { initials } from "@/lib/initials";

const messageKey = getListPortalMessagesQueryKey();
const messageTime = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });
const messageDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

export default function MessagePage() {
  return (
    <AccountLayout eyebrow="Lenog PORTAL" title="Message">
      {profile => (
        <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start">
          <SharedChat currentUserId={profile.id} canModerate={profile.role === "superadmin" || profile.role === "sysadmin"} />
          <OnlinePanel currentUserId={profile.id} />
        </div>
      )}
    </AccountLayout>
  );
}

function SharedChat({ currentUserId, canModerate }: { currentUserId: string; canModerate: boolean }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState("");
  const [selectedMessage, setSelectedMessage] = useState<PortalMessage>();
  const lastAttempt = useRef<PortalMessageInput | undefined>(undefined);
  const scrollArea = useRef<HTMLDivElement>(null);
  const followLatest = useRef(true);
  const timeline = useInfiniteQuery({
    queryKey: messageKey,
    queryFn: ({ pageParam, signal }) => listPortalMessages(pageParam === undefined ? undefined : { before: pageParam }, { signal }),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: page => page.nextBefore,
    // A full refresh re-downloads every loaded page, so it only runs when the newest page changes (below)
    // and once a minute to pick up removals further back.
    refetchInterval: 60_000,
  });
  // Every 5 seconds, check only the newest page for new or removed messages.
  const newest = useQuery({
    queryKey: [...messageKey, "newest"],
    queryFn: ({ signal }) => listPortalMessages(undefined, { signal }),
    refetchInterval: 5000,
  });
  const newestIds = newest.data?.messages.map(message => message.id).join(",");
  const seenNewestIds = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (newestIds === undefined) return;
    if (seenNewestIds.current !== undefined && seenNewestIds.current !== newestIds) {
      void queryClient.invalidateQueries({ queryKey: messageKey, exact: true });
    }
    seenNewestIds.current = newestIds;
  }, [newestIds, queryClient]);
  const messages = timeline.data?.pages.flatMap(page => page.messages).reverse() ?? [];
  const lastMessageId = messages.at(-1)?.id;
  const days = new Map<string, { date: Date; messages: PortalMessage[] }>();
  for (const message of messages) {
    const date = new Date(message.createdAt);
    const day = format(date, "yyyy-MM-dd");
    const group = days.get(day);
    if (group) group.messages.push(message);
    else days.set(day, { date, messages: [message] });
  }

  useLayoutEffect(() => {
    if (followLatest.current && scrollArea.current) {
      scrollArea.current.scrollTop = scrollArea.current.scrollHeight;
    }
  }, [lastMessageId]);

  const send = useMutation({
    mutationFn: (message: PortalMessageInput) => sendPortalMessage(message),
    onSuccess: (_message, input) => {
      lastAttempt.current = undefined;
      setDraft(current => current.trim() === input.body ? "" : current);
      followLatest.current = true;
      if (scrollArea.current) scrollArea.current.scrollTop = scrollArea.current.scrollHeight;
      return queryClient.invalidateQueries({ queryKey: messageKey });
    },
  });
  const remove = useMutation({
    mutationFn: (id: number) => removePortalMessage(id),
    onSuccess: () => {
      setSelectedMessage(undefined);
      return queryClient.invalidateQueries({ queryKey: messageKey });
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = draft.trim();
    if (!body || send.isPending) return;
    const input = lastAttempt.current?.body === body
      ? lastAttempt.current
      : { body, clientMessageId: crypto.randomUUID() };
    lastAttempt.current = input;
    send.mutate(input);
  }

  return (
    <section aria-label="Shared chat" className="portal-surface flex h-[calc(100dvh-13rem)] min-h-80 max-w-4xl flex-col">
      {(timeline.hasNextPage || timeline.isError) && (
        <div className="flex flex-wrap items-center justify-center gap-2 border-b border-gray-100 p-2">
          {timeline.hasNextPage && (
            <Button type="button" size="sm" variant="ghost" disabled={timeline.isFetching}
              onClick={() => void timeline.fetchNextPage({ cancelRefetch: false })}>
              {timeline.isFetchingNextPage ? "Loading…" : "Load earlier messages"}
            </Button>
          )}
          {timeline.isError && (
            <div className="flex flex-wrap items-center gap-2 text-sm text-red-700" role="alert">
              Couldn’t load messages.
              <Button type="button" size="sm" variant="outline" onClick={() => void timeline.refetch()}>Retry</Button>
            </div>
          )}
        </div>
      )}
      <div
        ref={scrollArea}
        role="log"
        aria-label="Chat messages"
        tabIndex={0}
        className="min-h-0 flex-1 overflow-y-auto p-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#0D7259] sm:p-6"
        onScroll={event => {
          const area = event.currentTarget;
          followLatest.current = area.scrollHeight - area.scrollTop - area.clientHeight < 64;
        }}
      >
        {timeline.isPending && <p className="text-sm text-gray-500">Loading messages…</p>}
        {timeline.isSuccess && messages.length === 0 && <p className="text-sm text-gray-500">No messages yet.</p>}
        <div className="space-y-5">
          {[...days].map(([day, group]) => (
            <div key={day}>
              <div className="mb-3 flex justify-center">
                <time dateTime={day} className="rounded-md bg-gray-100 px-2.5 py-1 text-[11px] font-medium text-gray-600">
                  {messageDate.format(group.date)}
                </time>
              </div>
              <ol className="space-y-3">
                {group.messages.map(message => (
                  <ChatMessage
                    key={message.id}
                    message={message}
                    own={message.senderId === currentUserId}
                    onRemove={canModerate ? () => { remove.reset(); setSelectedMessage(message); } : undefined}
                  />
                ))}
              </ol>
            </div>
          ))}
        </div>
      </div>
      <form onSubmit={submit} className="space-y-2 border-t border-[#0D7259]/15 p-4">
        <div className="flex items-end gap-2">
          <Label htmlFor="chat-message" className="sr-only">Message</Label>
          <Textarea id="chat-message" name="message" value={draft} maxLength={2000} required rows={2}
            className="max-h-40 min-w-0 resize-y" placeholder="Write a message…"
            onChange={event => {
              const value = event.target.value;
              if (lastAttempt.current?.body !== value.trim()) lastAttempt.current = undefined;
              setDraft(value);
              if (send.isError) send.reset();
            }} />
          <Button type="submit" className="shrink-0 bg-[#0D7259] text-white hover:bg-[#0A5C48]" disabled={!draft.trim() || send.isPending}>
            <Send className="size-4" aria-hidden /> {send.isPending ? "Sending…" : "Send"}
          </Button>
        </div>
        {send.isError && <p className="text-sm text-red-700" role="alert">{send.error.message}</p>}
      </form>
      <AlertDialog open={canModerate && !!selectedMessage} onOpenChange={open => { if (!open && !remove.isPending) setSelectedMessage(undefined); }}>
        <AlertDialogContent className="w-[calc(100%-2rem)] rounded-xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this message?</AlertDialogTitle>
            <AlertDialogDescription>The message from {selectedMessage?.senderName} will be removed from the shared chat.</AlertDialogDescription>
          </AlertDialogHeader>
          {remove.isError && <p className="text-sm text-red-700" role="alert">{remove.error.message}</p>}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>Cancel</AlertDialogCancel>
            <Button type="button" variant="destructive" disabled={remove.isPending}
              onClick={() => { if (selectedMessage) remove.mutate(selectedMessage.id); }}>
              {remove.isPending ? "Removing…" : "Remove message"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

function ChatMessage({ message, own, onRemove }: {
  message: PortalMessage;
  own: boolean;
  onRemove?: () => void;
}) {
  return (
    <li className={`flex items-end gap-2 ${own ? "flex-row-reverse" : ""}`}>
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={`Sender: ${message.senderName}`}
            title={message.senderName}
            className="shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Avatar className="size-8" aria-hidden>
              <AvatarFallback className="bg-primary/10 text-[11px] font-semibold text-primary">{initials(message.senderName)}</AvatarFallback>
            </Avatar>
          </button>
        </PopoverTrigger>
        <PopoverContent side="top" className="w-auto max-w-56 px-2.5 py-1.5 text-xs font-medium wrap-anywhere">
          {message.senderName}
        </PopoverContent>
      </Popover>
      <div className={`min-w-0 max-w-[min(76%,36rem)] rounded-xl px-3 py-2 ${own ? "rounded-br-sm bg-primary/10" : "rounded-bl-sm bg-muted"}`}>
        <p className="text-sm wrap-anywhere whitespace-pre-wrap text-foreground">{message.body}</p>
        <time dateTime={message.createdAt} className="mt-1 block text-right text-[10px] leading-tight text-muted-foreground">
          {messageTime.format(new Date(message.createdAt))}
        </time>
      </div>
      {onRemove && (
        <Button type="button" size="icon" variant="ghost" className="size-7 shrink-0 text-muted-foreground hover:text-red-700"
          aria-label={`Remove message from ${message.senderName}`} onClick={onRemove}>
          <Trash2 className="size-3.5" aria-hidden />
        </Button>
      )}
    </li>
  );
}
