import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { format } from "date-fns";
import { ChevronLeft, ChevronRight, ExternalLink, Megaphone } from "lucide-react";
import type { Announcement } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ease } from "@/lib/motion";
import { cn } from "@/lib/utils";

// Up to three announcements share the row (fewer when it is narrow); the rest are reached by scrolling or the arrows.
// One or two announcements widen to fill it instead of leaving a gap.
const cardWidth = (count: number) =>
  count === 1 ? "basis-full aspect-[16/10] @xl:aspect-[3/1]"
    : count === 2 ? "basis-[86%] aspect-[16/10] @xl:basis-[calc((100%-0.75rem)/2)]"
      : "basis-[86%] aspect-[16/10] @xl:basis-[calc((100%-0.75rem)/2)] @3xl:basis-[calc((100%-1.5rem)/3)]";

// The announcements staff see on the home page: picture cards in one framed row. Each opens its full announcement.
export function AnnouncementRow({ items, title, action, empty }: {
  items: Announcement[];
  title?: ReactNode;
  action?: ReactNode;
  empty?: ReactNode;
}) {
  const row = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<Announcement | null>(null);
  const [canGo, setCanGo] = useState({ back: false, on: false });
  const count = items.length;

  const measure = useCallback(() => {
    const el = row.current;
    const back = !!el && el.scrollLeft > 4;
    const on = !!el && el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setCanGo(current => current.back === back && current.on === on ? current : { back, on });
  }, []);

  useEffect(() => {
    measure();
    if (!row.current) return;
    const observer = new ResizeObserver(measure);
    observer.observe(row.current);
    return () => observer.disconnect();
  }, [count, measure]);

  const step = (direction: 1 | -1) => {
    const card = row.current?.firstElementChild;
    if (card) row.current?.scrollBy({ left: direction * card.getBoundingClientRect().width });
  };
  const arrows = canGo.back || canGo.on;

  return (
    <section aria-label="Announcements" className="min-w-0">
      {(title || action || arrows) && (
        <div className="mb-3 flex min-h-10 flex-wrap items-center justify-between gap-x-3 gap-y-2">
          {title}
          <div className="ml-auto flex items-center gap-2">
            {action}
            {arrows && (
              <>
                <ArrowButton label="Previous announcement" icon={ChevronLeft} disabled={!canGo.back} onClick={() => step(-1)} />
                <ArrowButton label="Next announcement" icon={ChevronRight} disabled={!canGo.on} onClick={() => step(1)} />
              </>
            )}
          </div>
        </div>
      )}
      {count === 0 ? empty : (
        <div className="@container rounded-[20px] border-2 border-[#17B890] bg-[#EAF7F2] p-3">
          <div ref={row} onScroll={measure}
            className="flex snap-x snap-mandatory gap-3 overflow-x-auto rounded-xl [scrollbar-width:none] motion-safe:scroll-smooth">
            {items.map(item => <AnnouncementCard key={item.id} item={item} className={cardWidth(count)} onClick={() => setOpen(item)} />)}
          </div>
        </div>
      )}
      <AnnouncementDetail item={open} onClose={() => setOpen(null)} />
    </section>
  );
}

function ArrowButton({ label, icon: Icon, disabled, onClick }: {
  label: string;
  icon: typeof ChevronLeft;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <Button type="button" variant="outline" size="icon" aria-label={label} disabled={disabled} onClick={onClick}
      className="size-10 rounded-full bg-white text-primary">
      <Icon className="size-4" aria-hidden />
    </Button>
  );
}

function AnnouncementCard({ item, className, onClick }: { item: Announcement; className: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Read announcement: ${item.title}`}
      className={cn("group relative shrink-0 grow-0 snap-start overflow-hidden rounded-xl bg-[#0B2D26] text-left text-white focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-[#6DE1BA]", className)}
    >
      {item.imageUrl ? (
        <img src={item.imageUrl} alt="" draggable={false}
          className="absolute inset-0 size-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]" />
      ) : (
        <span className="absolute inset-0 bg-[linear-gradient(150deg,#17B890_0%,#0D7259_55%,#0B2D26_100%)]">
          <span className="bg-dots-light absolute inset-0" aria-hidden />
          <span className="absolute left-1/2 top-[38%] flex size-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-[#071A18]/80">
            <Megaphone className="size-6" aria-hidden />
          </span>
        </span>
      )}
      {/* Darkens the lower part so the text stays readable on any image. */}
      <span className="absolute inset-0 bg-gradient-to-t from-[#071A18]/90 via-[#071A18]/35 to-transparent" aria-hidden />
      <span className="absolute inset-x-0 bottom-0 block px-3.5 pb-3">
        <span className="block text-xs text-[#DDEEE9]">Announcement</span>
        <span className="line-clamp-2 text-[15px] font-bold leading-snug">{item.title}</span>
        {item.summary && <span className="mt-0.5 line-clamp-1 text-xs text-white/85">{item.summary}</span>}
      </span>
    </button>
  );
}

export function AnnouncementDetail({ item, onClose }: { item: Announcement | null; onClose: () => void }) {
  return (
    <Dialog open={!!item} onOpenChange={next => !next && onClose()}>
      {/* The close button sits over the banner, so it gets a light background. */}
      <DialogContent className="max-h-[90vh] gap-0 overflow-y-auto p-0 sm:max-w-2xl sm:rounded-2xl [&>button]:z-10 [&>button]:rounded-full [&>button]:bg-white/90 [&>button]:p-1.5 [&>button]:opacity-100 [&>button]:shadow">
        {item && (
          <>
            <div className="relative aspect-[21/9] w-full overflow-hidden bg-gray-900 sm:rounded-t-2xl">
              {item.imageUrl ? (
                <img src={item.imageUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <div className="h-full w-full bg-gradient-to-br from-[#0D7259] via-[#0B6650] to-[#063D30]">
                  <div className="bg-dots-light h-full w-full" aria-hidden />
                </div>
              )}
            </div>
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: 0.05, ease }}
              className="space-y-4 p-6 sm:p-8"
            >
              <div className="space-y-1.5">
                <p className="text-xs font-medium uppercase tracking-wider text-[#0D7259]">
                  Announcement · {format(new Date(item.startsAt ?? item.createdAt), "d MMMM yyyy")}
                </p>
                <DialogTitle className="text-2xl font-semibold leading-tight text-gray-900">{item.title}</DialogTitle>
                <DialogDescription className={item.summary ? "text-base text-gray-600" : "sr-only"}>
                  {item.summary || `Announcement from ${item.authorName || "Lenog"}`}
                </DialogDescription>
              </div>
              {item.body && <div className="whitespace-pre-line border-t border-gray-100 pt-4 text-sm leading-relaxed text-gray-700">{item.body}</div>}
              <div className="flex flex-col-reverse gap-3 border-t border-gray-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-gray-400">{item.authorName ? `Posted by ${item.authorName}` : ""}</p>
                {item.linkUrl && (
                  <Button asChild className="bg-[#0D7259] text-white hover:bg-[#0A5C48]">
                    <a href={item.linkUrl} target="_blank" rel="noopener noreferrer">
                      Open link
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  </Button>
                )}
              </div>
            </motion.div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
