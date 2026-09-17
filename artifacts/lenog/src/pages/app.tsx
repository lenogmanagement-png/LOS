import { useEffect, useRef, useState } from "react";
import { useAuth, useClerk } from "@clerk/react";
import { Link, useLocation } from "wouter";
import { motion } from "framer-motion";
import { AppWindow, ArrowRight, ChevronDown, Clock, Layers, Lock, Megaphone, ShieldCheck } from "lucide-react";
import {
  useGetProfile,
  getGetProfileQueryKey,
  useListAccountSystems,
  getListAccountSystemsQueryKey,
  useListAnnouncements,
  getListAnnouncementsQueryKey,
  type AccountSystem,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { TopBar, TopBarLink } from "@/components/top-bar";
import { RequestAccessDialog } from "@/components/request-access-dialog";
import { OnlinePanel } from "@/components/online-panel";
import { AnnouncementCarousel } from "@/components/announcement-carousel";
import { initials } from "@/lib/initials";
import { canManageAnnouncements } from "@/lib/roles";
import { ease, spring } from "@/lib/motion";
import { useQueryClient } from "@tanstack/react-query";

const cardShadow = "shadow-[0_1px_2px_rgb(16_24_40/0.04),0_8px_24px_-12px_rgb(16_24_40/0.12)]";

function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

export default function App() {
  const { signOut } = useClerk();
  const { isLoaded, isSignedIn } = useAuth();
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [requestFor, setRequestFor] = useState<AccountSystem | null>(null);

  // Signed-out visitors (e.g. a bookmark or another system's Home button) sign in first instead of seeing Access Denied.
  useEffect(() => {
    if (isLoaded && !isSignedIn) setLocation("/", { replace: true });
  }, [isLoaded, isSignedIn, setLocation]);

  const { data: profile, isLoading: profileLoading, isError, error } = useGetProfile({
    query: {
      queryKey: getGetProfileQueryKey(),
      enabled: !!isSignedIn,
      retry: false, // Don't retry on 403
    }
  });
  const isLoading = !isSignedIn || profileLoading;

  const { data: systems = [], isLoading: systemsLoading } = useListAccountSystems({
    query: { queryKey: getListAccountSystemsQueryKey(), enabled: !!profile }
  });
  // Systems the user can open first; the API already sorts by name, and sort is stable.
  const ordered = [...systems].sort((a, b) => Number(b.hasAccess) - Number(a.hasAccess));
  const openable = systems.filter(system => system.hasAccess).length;
  const { data: announcements = [], isLoading: announcementsLoading } = useListAnnouncements({
    query: { queryKey: getListAnnouncementsQueryKey(), enabled: !!profile, refetchInterval: 5 * 60_000 }
  });
  const canManage = canManageAnnouncements(profile?.role);

  const handleLogout = async () => {
    queryClient.clear();
    await signOut({ redirectUrl: "/" });
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-dots flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-[#0D7259] border-t-transparent animate-spin" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="min-h-screen bg-dots flex flex-col items-center justify-center p-4">
        <div className="max-w-md w-full bg-white p-8 rounded-2xl border shadow-sm text-center space-y-6">
          <div className="text-red-600 font-medium">Access Denied</div>
          <p className="text-sm text-gray-600">
            {(error as any)?.message || "Your account has not been registered in the system. Please contact the administrator."}
          </p>
          <Button onClick={handleLogout} variant="outline">Log out</Button>
        </div>
      </div>
    );
  }

  // Everyone sees every system; superadmins also get a portal link
  return (
    <div className="min-h-screen bg-dots">
      <TopBar profile={profile}>
        {profile?.role === "superadmin" && <TopBarLink href="/admin" icon={ShieldCheck}>Superadmin Portal</TopBarLink>}
      </TopBar>

      <main className="w-full px-4 py-8 sm:px-6 sm:py-10">
        {/* Systems centred on the left; the online panel hugs the right edge of the screen (below the systems on small screens). */}
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="mx-auto w-full min-w-0 max-w-6xl">
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease }}
          className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"
        >
          <div>
            <p className="text-sm font-medium text-[#0D7259]">{greeting()}, {profile?.fullName.split(" ")[0]}</p>
            <h1 className="mt-1 text-3xl font-semibold text-gray-900">What's new</h1>
          </div>
          {canManage && (
            <Button asChild variant="outline" size="sm" className="self-start sm:self-auto">
              <Link href="/manage/announcements"><Megaphone className="h-4 w-4" />Manage announcements</Link>
            </Button>
          )}
        </motion.div>

        {/* Announcements first, for all staff; hidden when there are none. */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.05, ease }}
          className="mb-10"
        >
          {announcementsLoading ? (
            <div className="mx-auto aspect-[16/10] w-[84%] animate-pulse rounded-2xl bg-gray-200/70 sm:aspect-[21/9] sm:w-[72%]" />
          ) : (
            <AnnouncementCarousel
              items={announcements}
              empty={
                <div className={`rounded-2xl border border-dashed border-gray-300 bg-white/70 px-6 py-8 text-center ${cardShadow}`}>
                  <Megaphone className="mx-auto h-7 w-7 text-gray-300" />
                  <p className="mt-2 text-sm text-gray-500">No announcements right now.</p>
                </div>
              }
            />
          )}
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.1, ease }}
          className="mb-6 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between"
        >
          <div>
            <h2 className="text-2xl font-semibold text-gray-900">Your systems</h2>
            <p className="mt-1.5 text-sm text-gray-500">Click a system to see what's inside, then open it or request access.</p>
          </div>
          {systems.length > 0 && (
            <div className="flex gap-2">
              <StatPill value={openable} label="available to you" accent />
              <StatPill value={systems.length} label="systems in total" />
            </div>
          )}
        </motion.div>

        {systemsLoading ? (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 2xl:grid-cols-3">
            {[0, 1, 2].map(index => (
              <div key={index} className={`overflow-hidden rounded-2xl border border-gray-200/70 bg-white ${cardShadow}`}>
                <div className="aspect-[16/10] animate-pulse bg-gray-100" />
                <div className="space-y-2 p-4">
                  <div className="h-4 w-1/2 animate-pulse rounded bg-gray-100" />
                  <div className="h-3 w-3/4 animate-pulse rounded bg-gray-100" />
                </div>
              </div>
            ))}
          </div>
        ) : ordered.length === 0 ? (
          <div className={`rounded-2xl border border-dashed border-gray-300 bg-white/70 p-12 text-center ${cardShadow}`}>
            <AppWindow className="mx-auto h-8 w-8 text-gray-300" />
            <p className="mt-3 text-sm text-gray-500">No systems are connected to Lenog yet.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 2xl:grid-cols-3">
            {ordered.map((system, index) => (
              <SystemCard
                key={system.id}
                index={index}
                system={system}
                expanded={expandedId === system.id}
                onToggle={() => setExpandedId(current => current === system.id ? null : system.id)}
                onRequestAccess={() => setRequestFor(system)}
              />
            ))}
          </div>
        )}
        </div>
        <motion.div
          initial={{ opacity: 0, x: 12 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.5, delay: 0.15, ease }}
          className="lg:sticky lg:top-24"
        >
          <OnlinePanel currentUserId={profile?.id} />
        </motion.div>
        </div>
      </main>

      <RequestAccessDialog system={requestFor} onClose={() => setRequestFor(null)} />
    </div>
  );
}

function StatPill({ value, label, accent }: { value: number; label: string; accent?: boolean }) {
  return (
    <div className={`rounded-xl border px-4 py-2.5 ${accent ? "border-[#0D7259]/15 bg-[#0D7259]/5" : "border-gray-200/70 bg-white"} ${cardShadow}`}>
      <div className={`text-xl font-semibold leading-none ${accent ? "text-[#0D7259]" : "text-gray-900"}`}>{value}</div>
      <div className="mt-1 text-xs text-gray-500">{label}</div>
    </div>
  );
}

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

// Clicking a card expands it smoothly: the preview moves to the left and the details, modules and button sit on
// the right. Users with access get a button that opens the system (through its login-start page, which signs in
// via Lenog); others can request access.
function SystemCard({ system, index, expanded, onToggle, onRequestAccess }: {
  system: AccountSystem;
  index: number;
  expanded: boolean;
  onToggle: () => void;
  onRequestAccess: () => void;
}) {
  const panelId = `system-${system.id}-details`;
  const pending = !system.hasAccess && system.requestStatus === "pending";
  const cardRef = useRef<HTMLDivElement>(null);

  // Once the card has grown, bring it fully into view.
  useEffect(() => {
    if (!expanded) return;
    const timer = window.setTimeout(() => cardRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 350);
    return () => window.clearTimeout(timer);
  }, [expanded]);

  return (
    <motion.div
      ref={cardRef}
      layout
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={expanded ? undefined : { y: -4 }}
      transition={{ duration: 0.45, delay: index * 0.06, ease, layout: spring, y: { type: "spring", stiffness: 400, damping: 30 } }}
      style={{ borderRadius: 16 }}
      className={`overflow-hidden border bg-white transition-[box-shadow,border-color] duration-300 ${expanded
        ? "sm:col-span-2 2xl:col-span-3 border-[#0D7259]/30 shadow-[0_24px_60px_-24px_rgb(13_114_89/0.35)] md:grid md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"
        : `border-gray-200/70 ${cardShadow} hover:border-gray-300/80 hover:shadow-[0_20px_40px_-20px_rgb(16_24_40/0.25)]`}`}
    >
      <motion.button
        layout
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        aria-controls={panelId}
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
                {system.description || (system.hasAccess ? "Click to see details" : "Request access to use this system")}
              </p>
            </div>
            <motion.span
              animate={{ rotate: expanded ? 180 : 0 }}
              transition={spring}
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors ${expanded
                ? "bg-[#0D7259] text-white"
                : "bg-gray-100 text-gray-500 group-hover:bg-[#0D7259]/10 group-hover:text-[#0D7259]"}`}
            >
              <ChevronDown className="h-4 w-4" />
            </motion.span>
          </div>
        </div>
      </motion.button>

      {expanded && (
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

          <div className="mt-auto flex justify-end border-t border-gray-100 pt-5">
            {system.hasAccess && system.launchUrl ? (
              <Button asChild className="group/open h-11 rounded-xl bg-[#0D7259] px-5 text-white hover:bg-[#0A5C48]">
                <a href={system.launchUrl}>
                  Open {system.name}
                  <ArrowRight className="h-4 w-4 transition-transform group-hover/open:translate-x-1" />
                </a>
              </Button>
            ) : pending ? (
              <Button disabled variant="outline" className="h-11 rounded-xl px-5">
                <Clock className="h-4 w-4" />
                Request pending
              </Button>
            ) : (
              <Button onClick={onRequestAccess} variant="outline" className="h-11 rounded-xl border-[#0D7259]/40 px-5 text-[#0D7259] hover:border-[#0D7259] hover:bg-[#0D7259]/5 hover:text-[#0A5C48]">
                <Lock className="h-4 w-4" />
                No access, Request Access
              </Button>
            )}
          </div>
        </motion.div>
      )}
    </motion.div>
  );
}
