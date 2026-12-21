import { useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { AppWindow, ArrowRight, ChevronDown, Clock, Layers, Loader2, Lock, Pin } from "lucide-react";
import type { AccountSystem } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { initials } from "@/lib/initials";
import { ease, spring } from "@/lib/motion";


// Large preview on top, like a project card. Uses the superadmin's screenshot, or a coloured placeholder.
function SystemPreview({ system, pending, fill }: { system: AccountSystem; pending: boolean; fill: boolean }) {
  return (
    <div className={`relative overflow-hidden bg-gray-100 ${fill ? "aspect-[16/10] md:aspect-auto md:min-h-64 md:flex-1" : "aspect-[16/10]"}`}>
      {system.previewUrl ? (
        <img
          src={system.previewUrl}
          alt={`${system.name} preview`}
          loading="lazy"
          className={`h-full w-full object-cover object-left-top transition duration-500 ease-out group-hover:scale-[1.04] ${system.hasAccess ? "" : "grayscale-[60%] opacity-80"}`}
        />
      ) : (
        <div className={`relative flex h-full w-full items-center justify-center bg-gradient-to-br ${system.hasAccess
          ? "from-[#0D7259] via-[#0B6650] to-[#063D30]"
          : "from-gray-400 to-gray-500"}`}
        >
          <div className="bg-dots-light absolute inset-0" aria-hidden />
          <span className="relative text-4xl font-semibold tracking-tight text-white/90 transition-transform duration-500 ease-out group-hover:scale-110">
            {initials(system.name)}
          </span>
        </div>
      )}
      {/* Soft fade at the bottom so the preview sits into the card. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/10 to-transparent" aria-hidden />
      {!system.hasAccess && (
        <span className={`absolute left-3 top-3 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium shadow-sm backdrop-blur ${pending
          ? "bg-yellow-100/95 text-yellow-800"
          : "bg-white/90 text-gray-700"}`}
        >
          {pending ? <><Clock className="h-3 w-3" />Request pending</> : <><Lock className="h-3 w-3" />No access</>}
        </span>
      )}
    </div>
  );
}

// Expansion shows details and modules; the action is always visible outside the toggle.
// Open the configured login-start URL so the system initiates the existing LOS OIDC flow.
// Direct-launch systems the user can open skip the details: one click asks the server to recheck
// access (onLaunch) and then leaves for the system. Without access they keep the normal card.
export function SystemCard({ system, index, expanded, onToggle, onRequestAccess, onLaunch, launching = false, simple = false, pinned = false, pinDisabled = false, onPin }: {
  system: AccountSystem;
  index: number;
  expanded: boolean;
  onToggle: () => void;
  onRequestAccess: () => void;
  onLaunch?: () => void;
  launching?: boolean;
  simple?: boolean;
  pinned?: boolean;
  pinDisabled?: boolean;
  onPin?: () => void;
}) {
  const panelId = `system-${system.id}-details`;
  const pending = !system.hasAccess && system.requestStatus === "pending";
  const cardRef = useRef<HTMLDivElement>(null);
  const name = (simple && system.simpleViewName) || system.name;
  const checkedLaunch = !!((simple || system.directLaunch) && system.hasAccess && system.launchUrl && onLaunch);
  const directLaunch = !simple && checkedLaunch;

  // Once the card has grown, bring it fully into view.
  useEffect(() => {
    if (!expanded || simple) return;
    const timer = window.setTimeout(() => cardRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 350);
    return () => window.clearTimeout(timer);
  }, [expanded, simple]);

  // Square tiles are narrow on a phone, so their button is a little shorter with less side padding.
  const buttonSize = simple ? "h-9 gap-1.5 px-1.5 text-[13px] sm:h-10 sm:px-3 sm:text-sm" : "h-11 px-5";

  const action = system.hasAccess ? (
    checkedLaunch ? (
      <Button
        onClick={onLaunch}
        disabled={launching}
        aria-label={`Open System: ${name}`}
        className={`group/open ${buttonSize} w-full rounded-xl bg-[#0D7259] text-white hover:bg-[#0A5C48]`}
      >
        {launching ? "Opening…" : "Open System"}
        {launching ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4 transition-transform group-hover/open:translate-x-1" />}
      </Button>
    ) : system.launchUrl ? (
      <Button asChild className={`group/open ${buttonSize} w-full rounded-xl bg-[#0D7259] text-white hover:bg-[#0A5C48]`}>
        <a href={system.launchUrl} aria-label={`Open System: ${name}`}>
          Open System
          <ArrowRight className="h-4 w-4 transition-transform group-hover/open:translate-x-1" />
        </a>
      </Button>
    ) : (
      <Button disabled className={`${buttonSize} w-full rounded-xl`} title="The system's login-start address is unavailable. Contact your administrator.">
        Open System
      </Button>
    )
  ) : (
    <Button
      onClick={onRequestAccess}
      disabled={pending}
      aria-label={`Request Access: ${name}${pending ? " (request pending)" : ""}`}
      variant="outline"
      className={`${buttonSize} w-full rounded-xl border-[#0D7259]/40 text-[#0D7259] hover:border-[#0D7259] hover:bg-[#0D7259]/5 hover:text-[#0A5C48]`}
    >
      {pending ? <Clock className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
      {simple && pending ? "Request pending" : "Request Access"}
    </Button>
  );

  // Simple view: a square tile with the icon and name centred above one button.
  // aspect-square keeps it square; a long name on a narrow phone may make it a little taller instead of cutting the button off.
  if (simple) {
    return (
      <div className="portal-surface flex aspect-square min-w-0 flex-col gap-2 p-3 transition-[box-shadow,border-color] duration-300 hover:border-primary/25 hover:shadow-md sm:gap-3 sm:p-4">
        <div className="flex min-w-0 flex-1 flex-col items-center justify-center gap-1.5 text-center sm:gap-3">
          <div className={`flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-xl sm:size-14 sm:rounded-2xl ${system.hasAccess
            ? "bg-[#0D7259]/10 text-[#0D7259]"
            : "bg-gray-100 text-gray-400"}`}
          >
            {system.iconUrl
              ? <img src={system.iconUrl} alt="" loading="lazy" className={`size-full object-contain p-1.5 sm:p-2 ${system.hasAccess ? "" : "grayscale opacity-70"}`} />
              : <AppWindow aria-hidden className="size-5 sm:size-7" />}
          </div>
          <h3 title={name} className="line-clamp-3 min-h-[2lh] w-full min-w-0 break-words text-[13px] font-semibold leading-4 text-gray-900 sm:text-[15px] sm:leading-snug">{name}</h3>
        </div>
        {action}
      </div>
    );
  }

  return (
    <motion.div
      ref={cardRef}
      layout
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={expanded ? undefined : { y: -4 }}
      transition={{ duration: 0.45, delay: index * 0.06, ease, layout: spring, y: { type: "spring", stiffness: 400, damping: 30 } }}
      className={`portal-surface relative overflow-hidden transition-[box-shadow,border-color] duration-300 ${expanded
        ? "border-primary/30 shadow-md sm:col-span-2 md:grid md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] 2xl:col-span-3"
        : "hover:border-primary/25 hover:shadow-md"}`}
    >
      {onPin && (
        <TooltipProvider delayDuration={250}>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label={`${pinned ? "Unpin System" : "Pin System"}: ${system.name}`}
                aria-pressed={pinned}
                disabled={pinDisabled || !system.hasAccess}
                title={!system.hasAccess ? "Access is required to pin this system" : pinned ? "Unpin System" : "Pin System"}
                onClick={event => { event.stopPropagation(); onPin(); }}
                className={`absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full border bg-white/95 shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D7259] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${pinned ? "border-[#0D7259]/30 text-[#0D7259]" : "border-gray-200 text-gray-500 hover:text-[#0D7259]"}`}
              >
                <Pin aria-hidden="true" className={`h-4 w-4 ${pinned ? "fill-current" : ""}`} />
              </button>
            </TooltipTrigger>
            <TooltipContent>{pinned ? "Unpin System" : "Pin System"}</TooltipContent>
          </Tooltip>
        </TooltipProvider>
      )}
      <div className="flex min-w-0 flex-col">
        <motion.button
          layout
          type="button"
          onClick={directLaunch ? onLaunch : onToggle}
          disabled={directLaunch && launching}
          aria-busy={directLaunch && launching ? true : undefined}
          aria-label={directLaunch ? `Open System: ${system.name}` : undefined}
          aria-expanded={directLaunch ? undefined : expanded}
          aria-controls={directLaunch ? undefined : panelId}
          className="group block h-full w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0D7259]"
        >
          {/* When expanded, the preview stretches to fill the left column beside the details. */}
          <div className="flex h-full flex-col transition-transform duration-150 active:scale-[0.985]">
            <SystemPreview system={system} pending={pending} fill={expanded} />
            <div className="flex items-center gap-3 p-4">
              <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${system.hasAccess
                ? "bg-[#0D7259]/10 text-[#0D7259]"
                : "bg-gray-100 text-gray-400"}`}
              >
                <AppWindow className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold text-gray-900">{system.name}</div>
                <p className="mt-0.5 line-clamp-1 text-sm text-gray-500">
                  {system.description || (directLaunch ? "Click to open" : system.hasAccess ? "Click to see details" : "Request access to use this system")}
                </p>
              </div>
              {directLaunch ? (
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gray-100 text-gray-500 transition-colors group-hover:bg-[#0D7259]/10 group-hover:text-[#0D7259]">
                  {launching ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
                </span>
              ) : (
              <motion.span
                animate={{ rotate: expanded ? 180 : 0 }}
                transition={spring}
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors ${expanded
                  ? "bg-[#0D7259] text-white"
                  : "bg-gray-100 text-gray-500 group-hover:bg-[#0D7259]/10 group-hover:text-[#0D7259]"}`}
              >
                <ChevronDown className="h-4 w-4" />
              </motion.span>
              )}
            </div>
          </div>
        </motion.button>

        <div className="mt-auto border-t border-gray-100 p-4">
          {action}
        </div>
      </div>

      {expanded && !directLaunch && (
        <motion.div
          layout
          id={panelId}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.35, delay: 0.12, ease }}
          className="flex flex-col gap-6 border-t border-gray-100 p-6 md:border-l md:border-t-0"
        >
          <div>
            <h2 className="text-lg font-semibold text-gray-900">{system.name}</h2>
            {system.details
              ? <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-gray-600">{system.details}</p>
              : <p className="mt-2 text-sm text-gray-500">No further details have been added for this system yet.</p>}
          </div>

          {system.modules.length > 0 && (
            <div>
              <h3 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-gray-500">
                <Layers className="h-3.5 w-3.5 text-[#0D7259]" />
                Modules
                <span className="rounded-full bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold text-gray-600">{system.modules.length}</span>
              </h3>
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {system.modules.map((item, moduleIndex) => (
                  <motion.li
                    key={`${item.name}-${moduleIndex}`}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.35, delay: 0.18 + moduleIndex * 0.04, ease }}
                    className="rounded-xl border border-gray-200/70 bg-gradient-to-b from-white to-gray-50/80 p-3.5 transition-colors hover:border-[#0D7259]/30"
                  >
                    <div className="flex items-center gap-2 text-sm font-medium text-gray-900">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#0D7259]" />
                      {item.name}
                    </div>
                    {item.description && <p className="mt-1 whitespace-pre-line pl-3.5 text-sm text-gray-500">{item.description}</p>}
                  </motion.li>
                ))}
              </ul>
            </div>
          )}
        </motion.div>
      )}
    </motion.div>
  );
}
