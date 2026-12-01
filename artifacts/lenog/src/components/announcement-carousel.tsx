import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, type PanInfo } from "framer-motion";
import { format } from "date-fns";
import { ArrowRight, ChevronLeft, ChevronRight, ExternalLink, Megaphone } from "lucide-react";
import type { Announcement } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ease } from "@/lib/motion";

const AUTOPLAY_MS = 6000;
// Neighbouring slides sit one slide width (plus a gap) to each side and are dimmed.
const slideStyle = (offset: number) => ({
  x: `${offset * 104}%`,
  scale: offset === 0 ? 1 : 0.9,
  opacity: offset === 0 ? 1 : Math.abs(offset) === 1 ? 0.45 : 0,
  filter: offset === 0 ? "saturate(1)" : "saturate(0.55)",
});
const slideTransition = { type: "spring", stiffness: 260, damping: 32, mass: 0.9 } as const;
const wrap = (value: number, length: number) => ((value % length) + length) % length;
// A slide leaving the stage keeps moving the way the carousel turned.
const exitVariants = {
  exit: (dir: number) => ({ ...slideStyle(dir > 0 ? -3 : 3), transition: { duration: 0.35, ease } }),
};

// Steam-style announcement carousel: a large centre slide with faded neighbours peeking in on both sides.
// It loops endlessly, advances on its own, and each slide opens its full announcement.
export function AnnouncementCarousel({ items, empty, compact = false }: { items: Announcement[]; empty?: ReactNode; compact?: boolean }) {
  // `position` only ever counts up or down; the slide shown is `position` wrapped to the list, which makes the loop seamless.
  const [position, setPosition] = useState(0);
  const [direction, setDirection] = useState(1);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [open, setOpen] = useState<Announcement | null>(null);
  const panned = useRef(false);
  const count = items.length;
  const index = count ? wrap(position, count) : 0;

  const step = useCallback((delta: number) => {
    if (!delta) return;
    setDirection(Math.sign(delta));
    setPosition(current => current + delta);
  }, []);
  const goTo = (target: number) => {
    // Take the shorter way round the loop.
    let delta = target - index;
    if (delta > count / 2) delta -= count;
    if (delta < -count / 2) delta += count;
    step(delta);
  };

  // Advance every few seconds, pausing while someone is interacting or reading, or the tab is hidden.
  useEffect(() => {
    if (count < 2 || hovered || focused || open) return;
    const timer = window.setTimeout(() => {
      if (document.visibilityState === "visible") step(1);
    }, AUTOPLAY_MS);
    return () => window.clearTimeout(timer);
  }, [count, hovered, focused, open, position, step]);

  // Keep the position valid if announcements are removed while the page is open.
  useEffect(() => {
    if (count && Math.abs(position) > count * 1000) setPosition(wrap(position, count));
  }, [count, position]);

  if (!count) return <>{empty ?? null}</>;

  const offsets = count === 1 ? [0] : [-2, -1, 0, 1, 2];
  const current = items[index];

  const onPanEnd = (_: unknown, info: PanInfo) => {
    if (Math.abs(info.offset.x) < 50 || Math.abs(info.offset.x) < Math.abs(info.offset.y)) return;
    panned.current = true;
    step(info.offset.x < 0 ? 1 : -1);
    window.setTimeout(() => { panned.current = false; }, 50);
  };

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Announcements"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false); }}
      onKeyDown={event => {
        if (count < 2) return;
        if (event.key === "ArrowRight") { event.preventDefault(); step(1); }
        if (event.key === "ArrowLeft") { event.preventDefault(); step(-1); }
      }}
    >
      <div className="relative">
        {/* Soft fade on both edges, so the neighbouring slides melt into the page. */}
        <div className="overflow-hidden py-3 [mask-image:linear-gradient(to_right,transparent,black_9%,black_91%,transparent)]">
          <motion.div
            onPanEnd={onPanEnd}
            className={`relative mx-auto aspect-[16/10] touch-pan-y sm:aspect-[21/9] ${compact ? "w-4/5 sm:w-[68%]" : "w-[84%] sm:w-[72%]"}`}
          >
            <AnimatePresence initial={false} custom={direction}>
              {offsets.map(offset => {
                const virtual = position + offset;
                const item = items[wrap(virtual, count)];
                return (
                  <motion.div
                    key={virtual}
                    custom={direction}
                    initial={{ ...slideStyle(offset), opacity: 0 }}
                    animate={slideStyle(offset)}
                    variants={exitVariants}
                    exit="exit"
                    transition={slideTransition}
                    style={{ zIndex: 10 - Math.abs(offset) }}
                    className="absolute inset-0"
                    aria-hidden={offset !== 0}
                  >
                    <AnnouncementSlide
                      item={item}
                      active={offset === 0}
                      onClick={() => {
                        if (panned.current) return;
                        if (offset === 0) setOpen(item);
                        else step(offset);
                      }}
                    />
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </motion.div>
        </div>

        {count > 1 && (
          <>
            <ArrowButton side="left" onClick={() => step(-1)} />
            <ArrowButton side="right" onClick={() => step(1)} />
          </>
        )}
      </div>

      {count > 1 && (
        <div className="mt-2 flex items-center justify-center gap-1.5" role="group" aria-label="Choose an announcement">
          {items.map((item, dot) => {
            const active = dot === index;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => goTo(dot)}
                aria-label={`Show announcement ${dot + 1}: ${item.title}`}
                aria-current={active}
                className="group flex h-6 items-center px-0.5 focus-visible:outline-none"
              >
                <motion.span
                  animate={{ width: active ? 28 : 8 }}
                  transition={{ type: "spring", stiffness: 400, damping: 30 }}
                  className={`relative block h-2 overflow-hidden rounded-full transition-colors group-focus-visible:ring-2 group-focus-visible:ring-[#0D7259] ${active ? "bg-[#0D7259]/25" : "bg-gray-300 group-hover:bg-gray-400"}`}
                >
                  {/* Fills while the slide is showing, then the carousel moves on. */}
                  {active && (
                    <motion.span
                      key={`${position}-${hovered || focused || !!open}`}
                      initial={{ width: "0%" }}
                      animate={{ width: "100%" }}
                      transition={{ duration: hovered || focused || open ? 0 : AUTOPLAY_MS / 1000, ease: "linear" }}
                      className="absolute inset-y-0 left-0 rounded-full bg-[#0D7259]"
                    />
                  )}
                </motion.span>
              </button>
            );
          })}
        </div>
      )}

      <p className="sr-only" aria-live="polite">
        Announcement {index + 1} of {count}: {current.title}
      </p>

      <AnnouncementDetail item={open} onClose={() => setOpen(null)} />
    </section>
  );
}

function ArrowButton({ side, onClick }: { side: "left" | "right"; onClick: () => void }) {
  const Icon = side === "left" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={side === "left" ? "Previous announcement" : "Next announcement"}
      className={`absolute top-1/2 z-20 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-gray-800 shadow-[0_8px_24px_-8px_rgb(16_24_40/0.35)] ring-1 ring-black/5 backdrop-blur transition hover:scale-105 hover:bg-white active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D7259] ${side === "left" ? "left-1 sm:left-3" : "right-1 sm:right-3"}`}
    >
      <Icon className="h-5 w-5" />
    </button>
  );
}

function AnnouncementSlide({ item, active, onClick }: { item: Announcement; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      tabIndex={active ? 0 : -1}
      aria-label={active ? `Read announcement: ${item.title}` : `Go to announcement: ${item.title}`}
      className="group relative block h-full w-full overflow-hidden rounded-2xl bg-gray-900 text-left shadow-[0_24px_48px_-24px_rgb(16_24_40/0.45)] ring-1 ring-black/5 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0D7259]/40"
    >
      {item.imageUrl ? (
        <img
          src={item.imageUrl}
          alt=""
          draggable={false}
          className={`absolute inset-0 h-full w-full object-cover transition-transform duration-700 ease-out ${active ? "group-hover:scale-[1.03]" : ""}`}
        />
      ) : (
        <div className="absolute inset-0 bg-gradient-to-br from-[#0D7259] via-[#0B6650] to-[#063D30]">
          <div className="bg-dots-light absolute inset-0" aria-hidden />
          <Megaphone className="absolute -right-6 -top-6 h-40 w-40 rotate-12 text-white/10 sm:h-56 sm:w-56" aria-hidden />
        </div>
      )}
      {/* Darkens the lower part so the text stays readable on any image. */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" aria-hidden />

      <div className="absolute inset-x-0 bottom-0 space-y-1.5 p-4 text-white sm:space-y-2 sm:p-7">
        <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-medium uppercase tracking-wider ring-1 ring-white/20 backdrop-blur">
          <Megaphone className="h-3 w-3" />
          Announcement
        </span>
        <h3 className="line-clamp-2 text-lg font-semibold leading-snug sm:text-3xl">{item.title}</h3>
        {item.summary && <p className="line-clamp-2 hidden max-w-2xl text-sm text-white/80 sm:block sm:text-base">{item.summary}</p>}
        <span className="inline-flex items-center gap-1.5 pt-1 text-sm font-medium text-white/90">
          Read more
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
        </span>
      </div>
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
