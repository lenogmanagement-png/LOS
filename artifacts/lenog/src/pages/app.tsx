import { useEffect, useRef, useState } from "react";
import { useAuth, useClerk } from "@clerk/react";
import { Link, useLocation } from "wouter";
import { motion } from "framer-motion";
import { AppWindow, Megaphone, ShieldCheck } from "lucide-react";
import {
  useGetProfile,
  getGetProfileQueryKey,
  useListAccountSystems,
  getListAccountSystemsQueryKey,
  useListAnnouncements,
  getListAnnouncementsQueryKey,
  launchAccountSystem,
  type AccountSystem,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { TopBar, TopBarLink } from "@/components/top-bar";
import { RequestAccessDialog } from "@/components/request-access-dialog";
import { OnlinePanel } from "@/components/online-panel";
import { AnnouncementCarousel } from "@/components/announcement-carousel";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { useHomepagePreferences } from "@/hooks/use-homepage-preferences";
import { SystemCard } from "@/components/system-card";
import { canManageAnnouncements } from "@/lib/roles";
import { ease } from "@/lib/motion";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { navigateTo } from "@/lib/navigate";

const cardShadow = "shadow-[0_1px_2px_rgb(16_24_40/0.04),0_8px_24px_-12px_rgb(16_24_40/0.12)]";

function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

export default function App() {
  const { signOut } = useClerk();
  const { isLoaded, isSignedIn, userId } = useAuth();
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [requestFor, setRequestFor] = useState<AccountSystem | null>(null);
  const [launchingId, setLaunchingId] = useState<number | null>(null);
  // A ref, not state, so a fast double-click can't start two launches before React re-renders.
  const launchingRef = useRef(false);
  const { toast } = useToast();

  // Coming back with the browser's Back button can restore this page from memory, so clear "Opening…".
  useEffect(() => {
    const reset = (event: PageTransitionEvent) => { if (event.persisted) { launchingRef.current = false; setLaunchingId(null); } };
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  // Direct-launch systems: the server rechecks the grant now, then the whole tab goes to the system's
  // registered login-start address (never an iframe). /oidc/authorize checks the grant once more.
  const launch = async (system: AccountSystem) => {
    if (launchingRef.current) return;
    launchingRef.current = true;
    setLaunchingId(system.id);
    try {
      const { redirectTo } = await launchAccountSystem(system.id);
      if (!/^https:\/\//.test(redirectTo)) throw new Error("This system's login-start address is unavailable. Contact your administrator.");
      navigateTo(redirectTo);
    } catch (err) {
      launchingRef.current = false;
      setLaunchingId(null);
      toast({ title: `Couldn't open ${system.name}`, description: err instanceof Error ? err.message : "Please try again.", variant: "destructive" });
      void queryClient.invalidateQueries({ queryKey: getListAccountSystemsQueryKey() });
    }
  };

  // Signed-out visitors (e.g. a bookmark or another system's Home button) sign in first instead of seeing Access Denied.
  useEffect(() => {
    if (isLoaded && !isSignedIn) setLocation("/", { replace: true });
  }, [isLoaded, isSignedIn, setLocation]);

  const { data: profile, isLoading: profileLoading, isError, error } = useGetProfile({
    query: {
      queryKey: getGetProfileQueryKey(),
      enabled: !!isSignedIn,
      refetchInterval: 15_000,
      retry: false, // Don't retry on 403
    }
  });
  const isLoading = !isSignedIn || profileLoading;

  const { data: systems = [], isLoading: systemsLoading } = useListAccountSystems({
    query: { queryKey: getListAccountSystemsQueryKey(), enabled: !!profile }
  });
  const preferences = useHomepagePreferences(userId ?? undefined, !!isSignedIn && !!profile);
  const isPinned = (system: AccountSystem) => system.hasAccess && preferences.pinnedIds.has(system.id);
  // Preserve the API's name order within each group, including the existing access-first order.
  const ordered = [...systems].filter(system => preferences.tab === "all" || isPinned(system))
    .sort((a, b) => Number(isPinned(b)) - Number(isPinned(a)) || Number(b.hasAccess) - Number(a.hasAccess));
  const openable = systems.filter(system => system.hasAccess).length;
  const { data: announcements = [], isLoading: announcementsLoading } = useListAnnouncements({
    query: { queryKey: getListAnnouncementsQueryKey(), enabled: !!profile, refetchInterval: 15_000, refetchOnWindowFocus: "always" }
  });
  const canManage = canManageAnnouncements(profile);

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
        {/* Systems fill the available width; the online panel sits on the right (below the systems on small screens). */}
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="w-full min-w-0">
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
            <p className="mt-1.5 text-sm text-gray-500">Open a system or request access below. Click a card to see details.</p>
          </div>
          {systems.length > 0 && (
            <div className="flex gap-2">
              <StatPill value={openable} label="available to you" accent />
              <StatPill value={systems.length} label="systems in total" />
            </div>
          )}
        </motion.div>

        <Tabs value={preferences.tab} onValueChange={tab => preferences.change({ tab: tab as "all" | "pinned" })}>
          <TabsList aria-label="System views" className="mb-4 max-w-full">
            <TabsTrigger value="all" disabled={!preferences.isSuccess || preferences.busy} className="data-[state=active]:text-[#0D7259]">All Systems</TabsTrigger>
            <TabsTrigger value="pinned" disabled={!preferences.isSuccess || preferences.busy} className="data-[state=active]:text-[#0D7259]">My Pinned Systems</TabsTrigger>
          </TabsList>
          <div role="status" aria-live="polite" className="mb-3 text-sm text-gray-500">
            {preferences.isPending ? "Loading your preferences…" : preferences.busy ? "Saving preferences…" : preferences.saved && !preferences.saveError ? "Preferences saved." : ""}
          </div>
          {preferences.isError && <div role="alert" className="mb-4 text-sm text-red-700">Unable to load your preferences. You can still open your systems. <Button variant="outline" size="sm" onClick={() => void preferences.refetch()}>Try again</Button></div>}
          {preferences.saveError && <p role="alert" className="mb-4 text-sm text-red-700">Unable to save your change. Your saved preferences have been restored. Please try again.</p>}
          {/* Both views reuse the existing cards and actions. */}
          {["all", "pinned"].map(tab => <TabsContent key={tab} value={tab} forceMount hidden={preferences.tab !== tab}>
            {preferences.tab === tab && <>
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
              ) : preferences.tab === "pinned" && ordered.length === 0 ? (
                <div className={`rounded-2xl border border-dashed border-gray-300 bg-white/70 p-8 text-center ${cardShadow}`}>
                  <p className="text-sm text-gray-500">No pinned systems yet. Visit All Systems to pin your frequently used systems.</p>
                  <Button variant="outline" className="mt-4" disabled={preferences.busy} onClick={() => preferences.change({ tab: "all" })}>All Systems</Button>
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
                      onLaunch={() => void launch(system)}
                      launching={launchingId === system.id}
                      pinned={isPinned(system)}
                      pinDisabled={!preferences.isSuccess || preferences.busy}
                      onPin={() => preferences.change({ systemId: system.id, pinned: !isPinned(system) })}
                    />
                  ))}
                </div>
              )}
            </>}
          </TabsContent>)}
        </Tabs>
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
