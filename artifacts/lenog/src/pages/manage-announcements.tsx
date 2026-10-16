import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { format } from "date-fns";
import { ArrowDown, ArrowUp, ImagePlus, Megaphone, MoreHorizontal, Pencil, Plus, ShieldAlert, Trash2 } from "lucide-react";
import {
  useListManagedAnnouncements,
  getListManagedAnnouncementsQueryKey,
  getListAnnouncementsQueryKey,
  useCreateAnnouncement,
  useUpdateAnnouncement,
  useDeleteAnnouncement,
  useReorderAnnouncements,
  type ManagedAnnouncement,
} from "@workspace/api-client-react";
import { AccountLayout } from "@/components/account-layout";
import { AnnouncementCarousel } from "@/components/announcement-carousel";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useToast } from "@/hooks/use-toast";
import { toPreviewDataUrl } from "@/lib/preview-image";
import { canManageAnnouncements } from "@/lib/roles";
import { isHttpsUrl } from "@/lib/urls";
import { ease } from "@/lib/motion";

const statusStyles: Record<ManagedAnnouncement["status"], { label: string; className: string }> = {
  live: { label: "Live", className: "bg-emerald-50 text-emerald-700 ring-emerald-600/20" },
  scheduled: { label: "Scheduled", className: "bg-sky-50 text-sky-700 ring-sky-600/20" },
  ended: { label: "Ended", className: "bg-gray-100 text-gray-600 ring-gray-500/20" },
  hidden: { label: "Hidden", className: "bg-amber-50 text-amber-700 ring-amber-600/20" },
};

// <input type="datetime-local"> works in the viewer's local time, the API in ISO time.
const pad = (value: number) => String(value).padStart(2, "0");
const toLocalInput = (iso?: string) => {
  if (!iso) return "";
  const date = new Date(iso);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
const fromLocalInput = (value: string) => value ? new Date(value).toISOString() : null;
const when = (iso: string) => format(new Date(iso), "d MMM yyyy, HH:mm");

const announcementSchema = z.object({
  title: z.string().trim().min(1, "Enter a title").max(120, "Max 120 characters"),
  summary: z.string().trim().max(300, "Max 300 characters"),
  body: z.string().trim().max(10000, "Max 10,000 characters"),
  linkUrl: z.string().trim().max(2000, "Too long").refine(value => !value || isHttpsUrl(value), "Enter a full address starting with https://"),
  visible: z.boolean(),
  startsAt: z.string(),
  endsAt: z.string(),
}).refine(values => !values.startsAt || !values.endsAt || new Date(values.endsAt) > new Date(values.startsAt), {
  path: ["endsAt"], message: "Must be after the start",
});
type AnnouncementValues = z.infer<typeof announcementSchema>;
const emptyValues: AnnouncementValues = { title: "", summary: "", body: "", linkUrl: "", visible: true, startsAt: "", endsAt: "" };

export default function ManageAnnouncements() {
  return (
    <AccountLayout
      eyebrow="System Admin"
      title="Announcements"
      description="Create the slides everyone sees at the top of their home page. Each slide opens its full announcement."
      wide
    >
      {profile => canManageAnnouncements(profile) ? <AnnouncementManager /> : <NoPermission />}
    </AccountLayout>
  );
}

function NoPermission() {
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
        <ShieldAlert className="h-8 w-8 text-gray-300" />
        <p className="font-medium text-gray-900">You can't manage announcements</p>
        <p className="max-w-sm text-sm text-gray-500">Announcers, System Admins and superadmins can manage announcements. Ask a superadmin for Announcer privileges.</p>
      </CardContent>
    </Card>
  );
}

function AnnouncementManager() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data: items = [], isLoading } = useListManagedAnnouncements({
    query: { queryKey: getListManagedAnnouncementsQueryKey(), refetchInterval: 15_000 },
  });
  const reorder = useReorderAnnouncements();
  const remove = useDeleteAnnouncement();
  const [editing, setEditing] = useState<ManagedAnnouncement | "new" | null>(null);
  const [deleting, setDeleting] = useState<ManagedAnnouncement | null>(null);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: getListManagedAnnouncementsQueryKey() });
    queryClient.invalidateQueries({ queryKey: getListAnnouncementsQueryKey() });
  };

  const move = (index: number, delta: number) => {
    const ids = items.map(item => item.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    // Show the new order straight away; the server's answer replaces it.
    queryClient.setQueryData(getListManagedAnnouncementsQueryKey(), ids.map(id => items.find(item => item.id === id)!));
    reorder.mutate({ data: { ids } }, {
      onSuccess: refresh,
      onError: (err: any) => {
        refresh();
        toast({ title: "Could not change the order", description: err.message, variant: "destructive" });
      },
    });
  };

  const confirmDelete = () => {
    if (!deleting) return;
    remove.mutate({ id: deleting.id }, {
      onSuccess: () => {
        toast({ title: "Announcement removed" });
        setDeleting(null);
        refresh();
      },
      onError: (err: any) => toast({ title: "Could not remove announcement", description: err.message, variant: "destructive" }),
    });
  };

  const live = items.filter(item => item.status === "live");

  return (
    <div className="space-y-8">
      <Card>
        <CardHeader>
          <CardTitle>Preview</CardTitle>
          <CardDescription>What staff see right now. Only live announcements are shown, in the order below.</CardDescription>
        </CardHeader>
        <CardContent>
          <AnnouncementCarousel
            items={live}
            empty={<p className="rounded-xl border border-dashed border-gray-300 py-10 text-center text-sm text-gray-500">No live announcements. Staff see "No announcements right now" until one goes live.</p>}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between sm:space-y-0">
          <div className="space-y-1.5">
            <CardTitle>All announcements</CardTitle>
            <CardDescription>Use the arrows to change the order. New announcements are added at the front.</CardDescription>
          </div>
          <Button onClick={() => setEditing("new")} className="bg-[#0D7259] text-white hover:bg-[#0A5C48]">
            <Plus className="h-4 w-4" />
            New announcement
          </Button>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-3">
              {[0, 1].map(index => <div key={index} className="h-24 animate-pulse rounded-xl bg-gray-100" />)}
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-gray-300 py-12 text-center">
              <Megaphone className="h-8 w-8 text-gray-300" />
              <p className="text-sm text-gray-500">No announcements yet.</p>
              <Button variant="outline" onClick={() => setEditing("new")}><Plus className="h-4 w-4" />Create the first one</Button>
            </div>
          ) : (
            <ul className="space-y-3">
              <AnimatePresence initial={false}>
                {items.map((item, index) => (
                  <motion.li
                    key={item.id}
                    layout
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, x: -12 }}
                    transition={{ duration: 0.25, ease, layout: { type: "spring", stiffness: 400, damping: 35 } }}
                    className="flex flex-col gap-3 rounded-xl border border-gray-200/80 bg-white p-3 transition-colors hover:border-gray-300 sm:flex-row sm:items-center"
                  >
                    <div className="flex items-center gap-3 sm:contents">
                      <div className="flex flex-col gap-1">
                        <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Move ${item.title} earlier`}
                          disabled={index === 0 || reorder.isPending} onClick={() => move(index, -1)}>
                          <ArrowUp className="h-4 w-4" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Move ${item.title} later`}
                          disabled={index === items.length - 1 || reorder.isPending} onClick={() => move(index, 1)}>
                          <ArrowDown className="h-4 w-4" />
                        </Button>
                      </div>
                      <div className="relative aspect-[16/9] w-32 shrink-0 overflow-hidden rounded-lg bg-gradient-to-br from-[#0D7259] to-[#063D30] sm:w-40">
                        {item.imageUrl
                          ? <img src={item.imageUrl} alt="" className="h-full w-full object-cover" />
                          : <Megaphone className="absolute left-1/2 top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 text-white/40" />}
                      </div>
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-medium text-gray-900">{item.title}</span>
                        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${statusStyles[item.status].className}`}>
                          {statusStyles[item.status].label}
                        </span>
                      </div>
                      {item.summary && <p className="line-clamp-1 text-sm text-gray-500">{item.summary}</p>}
                      <p className="text-xs text-gray-400">
                        {item.startsAt ? `From ${when(item.startsAt)}` : "Shows immediately"}
                        {item.endsAt ? ` · until ${when(item.endsAt)}` : " · no end date"}
                        {item.authorName && ` · by ${item.authorName}`}
                      </p>
                    </div>
                    <div className="flex shrink-0 justify-end gap-2">
                      <Button size="sm" variant="outline" onClick={() => setEditing(item)}>
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button size="sm" variant="outline" className="px-2" aria-label={`More actions for ${item.title}`}>
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="rounded-xl p-1.5">
                          <DropdownMenuItem className="cursor-pointer gap-2 text-red-600 focus:text-red-600" onSelect={() => setDeleting(item)}>
                            <Trash2 className="h-4 w-4" />Remove
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          )}
        </CardContent>
      </Card>

      <AnnouncementDialog
        key={editing === "new" ? "new" : editing?.id ?? "closed"}
        announcement={editing}
        onClose={() => setEditing(null)}
        onSaved={refresh}
      />

      <Dialog open={!!deleting} onOpenChange={open => !open && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove "{deleting?.title}"?</DialogTitle>
            <DialogDescription>It disappears from everyone's home page straight away. This can't be undone. To take it down temporarily, edit it and turn off "Show on the home page" instead.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>Cancel</Button>
            <Button onClick={confirmDelete} disabled={remove.isPending} className="bg-red-600 text-white hover:bg-red-700">
              {remove.isPending ? "Removing..." : "Remove"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function AnnouncementDialog({ announcement, onClose, onSaved }: {
  announcement: ManagedAnnouncement | "new" | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const existing = announcement && announcement !== "new" ? announcement : null;
  const create = useCreateAnnouncement();
  const update = useUpdateAnnouncement();
  const inputRef = useRef<HTMLInputElement>(null);
  const [image, setImage] = useState<string | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [processing, setProcessing] = useState(false);

  const form = useForm<AnnouncementValues>({
    resolver: zodResolver(announcementSchema),
    defaultValues: existing ? {
      title: existing.title,
      summary: existing.summary,
      body: existing.body,
      linkUrl: existing.linkUrl ?? "",
      visible: existing.visible,
      startsAt: toLocalInput(existing.startsAt),
      endsAt: toLocalInput(existing.endsAt),
    } : emptyValues,
  });

  useEffect(() => {
    setImage(null);
    setRemoveImage(false);
  }, [announcement]);

  const shownImage = image ?? (removeImage ? null : existing?.imageUrl ?? null);
  const saving = create.isPending || update.isPending;

  const onFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setProcessing(true);
    try {
      setImage(await toPreviewDataUrl(file));
      setRemoveImage(false);
    } catch (err: any) {
      toast({ title: "Could not use this image", description: err.message, variant: "destructive" });
    } finally {
      setProcessing(false);
    }
  };

  const onSubmit = (values: AnnouncementValues) => {
    const data = {
      title: values.title,
      summary: values.summary,
      body: values.body,
      linkUrl: values.linkUrl || null,
      visible: values.visible,
      startsAt: fromLocalInput(values.startsAt),
      endsAt: fromLocalInput(values.endsAt),
      ...(image && { image }),
      ...(removeImage && !image && { removeImage: true }),
    };
    const done = {
      onSuccess: () => {
        toast({ title: existing ? "Announcement updated" : "Announcement posted" });
        onSaved();
        onClose();
      },
      onError: (err: any) => toast({ title: "Could not save announcement", description: err.message, variant: "destructive" }),
    };
    if (existing) update.mutate({ id: existing.id, data }, done);
    else create.mutate({ data }, done);
  };

  return (
    <Dialog open={!!announcement} onOpenChange={open => !open && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{existing ? "Edit announcement" : "New announcement"}</DialogTitle>
          <DialogDescription>The banner, title and summary appear on the slide. The details show when someone opens it.</DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
            <div className="space-y-2">
              <Label>Banner image</Label>
              <div className="relative aspect-[21/9] overflow-hidden rounded-xl border bg-gradient-to-br from-[#0D7259] via-[#0B6650] to-[#063D30]">
                {shownImage
                  ? <img src={shownImage} alt="Banner preview" className="h-full w-full object-cover" />
                  : <div className="flex h-full flex-col items-center justify-center gap-1 text-white/70">
                      <Megaphone className="h-7 w-7" />
                      <span className="text-xs">No image: a green banner is used</span>
                    </div>}
              </div>
              <p className="text-xs text-muted-foreground">A wide image works best (about 21:9). PNG, JPEG or WebP; it's resized automatically.</p>
              <div className="flex gap-2">
                <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={onFile} />
                <Button type="button" size="sm" variant="outline" onClick={() => inputRef.current?.click()} disabled={processing}>
                  <ImagePlus className="h-4 w-4" />
                  {processing ? "Preparing..." : shownImage ? "Replace image" : "Upload image"}
                </Button>
                {shownImage && (
                  <Button type="button" size="sm" variant="ghost" className="text-red-600 hover:text-red-700"
                    onClick={() => { setImage(null); setRemoveImage(true); }}>
                    Remove image
                  </Button>
                )}
              </div>
            </div>

            <FormField control={form.control} name="title" render={({ field }) => (
              <FormItem>
                <FormLabel>Title</FormLabel>
                <FormControl><Input placeholder="e.g. Hari Raya office hours" {...field} /></FormControl>
                <FormMessage />
              </FormItem>
            )} />
            <FormField control={form.control} name="summary" render={({ field }) => (
              <FormItem>
                <FormLabel>Summary (optional)</FormLabel>
                <FormControl><Textarea rows={2} placeholder="One or two lines shown on the slide" {...field} /></FormControl>
                <FormMessage />
              </FormItem>
            )} />
            <FormField control={form.control} name="body" render={({ field }) => (
              <FormItem>
                <FormLabel>Details (optional)</FormLabel>
                <FormControl><Textarea rows={6} placeholder="The full announcement. Line breaks are kept." {...field} /></FormControl>
                <FormMessage />
              </FormItem>
            )} />
            <FormField control={form.control} name="linkUrl" render={({ field }) => (
              <FormItem>
                <FormLabel>Link (optional)</FormLabel>
                <FormControl><Input placeholder="https://..." {...field} /></FormControl>
                <FormDescription>Adds an "Open link" button to the announcement, e.g. a form or document.</FormDescription>
                <FormMessage />
              </FormItem>
            )} />

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField control={form.control} name="startsAt" render={({ field }) => (
                <FormItem>
                  <FormLabel>Show from (optional)</FormLabel>
                  <FormControl><Input type="datetime-local" {...field} /></FormControl>
                  <FormDescription>Leave empty to show straight away.</FormDescription>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="endsAt" render={({ field }) => (
                <FormItem>
                  <FormLabel>Show until (optional)</FormLabel>
                  <FormControl><Input type="datetime-local" {...field} /></FormControl>
                  <FormDescription>Leave empty to keep it showing.</FormDescription>
                  <FormMessage />
                </FormItem>
              )} />
            </div>

            <FormField control={form.control} name="visible" render={({ field }) => (
              <FormItem className="flex items-center justify-between gap-4 rounded-xl border p-4">
                <div className="space-y-0.5">
                  <FormLabel>Show on the home page</FormLabel>
                  <FormDescription>Turn off to keep it as a hidden draft.</FormDescription>
                </div>
                <FormControl><Switch checked={field.value} onCheckedChange={field.onChange} /></FormControl>
              </FormItem>
            )} />

            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
              <Button type="submit" disabled={saving || processing} className="bg-[#0D7259] text-white hover:bg-[#0A5C48]">
                {saving ? "Saving..." : existing ? "Save changes" : "Post announcement"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
