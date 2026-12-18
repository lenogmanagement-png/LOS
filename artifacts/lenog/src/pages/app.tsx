import { useEffect } from "react";
import { useAuth, useClerk } from "@clerk/react";
import { Link, useLocation } from "wouter";
import { motion } from "framer-motion";
import { ArrowUpRight, Megaphone, ShieldCheck } from "lucide-react";
import {
  useGetProfile,
  getGetProfileQueryKey,
  useListAnnouncements,
  getListAnnouncementsQueryKey,
  getListHomepageShortcutsQueryKey,
  launchHomepageShortcut,
  useListHomepageShortcuts,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { TopBarLink } from "@/components/top-bar";
import { PortalLayout } from "@/components/portal-layout";
import { TmsTasksPanel } from "@/components/tms-tasks-panel";
import { DevDiariesPanel } from "@/components/dev-diaries-panel";
import { OnlinePanel } from "@/components/online-panel";
import { SharedCalendar } from "@/components/shared-calendar";
import { NoticeBoard } from "@/components/notice-board";
import { AnnouncementCarousel } from "@/components/announcement-carousel";
import { SystemsDirectory } from "@/components/systems-directory";
import { usePortalLaunch } from "@/hooks/use-portal-launch";
import { canManageAnnouncements } from "@/lib/roles";
import { ease } from "@/lib/motion";
import { useQueryClient } from "@tanstack/react-query";

function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

export default function App() {
  const { signOut } = useClerk();
  const { isLoaded, isSignedIn } = useAuth();
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const launcher = usePortalLaunch();
  const { launch, launchingKey } = launcher;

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

  const shortcuts = useListHomepageShortcuts({
    query: { queryKey: getListHomepageShortcutsQueryKey(), enabled: !!profile, retry: false, refetchOnWindowFocus: "always" },
    request: { cache: "no-store" },
  });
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
    <PortalLayout profile={profile} actions={profile?.role === "superadmin" && <TopBarLink href="/admin" icon={ShieldCheck}>Superadmin Portal</TopBarLink>}>
      <main className="w-full px-4 pt-3 pb-8 sm:px-6 sm:pt-4 sm:pb-10">
        {/* Systems fill the available width; the online panel sits on the right (below the systems on small screens). */}
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start">
        <div className="w-full min-w-0">
        <p className="mb-3 text-sm font-semibold text-primary">{greeting()}, {profile?.fullName.split(" ")[0]}</p>
        <div role="group" aria-label="Homepage shortcuts" className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {shortcuts.data?.map(shortcut => {
            const key = `shortcut-${shortcut.slot}`;
            const opening = launchingKey === key;
            return (
              <Button
                key={shortcut.slot}
                type="button"
                variant="outline"
                className="h-auto min-h-10 min-w-0 justify-between gap-2 border-card-border px-3 py-2 text-left text-xs text-primary"
                disabled={shortcut.status !== "ready" || launchingKey !== null}
                onClick={() => void launch(key, shortcut.label, () => launchHomepageShortcut(shortcut.slot), getListHomepageShortcutsQueryKey(), true)}
              >
                <span className="min-w-0 whitespace-normal break-words">
                  <span className="block">{shortcut.label}</span>
                  {opening && <span className="block text-xs font-normal">Opening…</span>}
                  {shortcut.status === "unconfigured" && <span className="block text-xs font-normal text-gray-600">Setup required</span>}
                  {shortcut.status === "unavailable" && <span className="block text-xs font-normal text-gray-600">Unavailable</span>}
                </span>
                <ArrowUpRight aria-hidden="true" className="h-4 w-4 shrink-0" />
              </Button>
            );
          })}
          {shortcuts.isPending && <p className="col-span-full text-sm text-gray-500" role="status">Loading shortcuts…</p>}
          {shortcuts.isError && <div className="col-span-full flex items-center gap-2 text-sm text-gray-600" role="alert">
            Unable to load shortcuts. <Button variant="outline" size="sm" onClick={() => void shortcuts.refetch()}>Retry shortcuts</Button>
          </div>}
        </div>
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease }}
          className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"
        >
          <div>
            <h1 className="text-[22px] font-bold tracking-tight text-foreground">What's new</h1>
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
          className="mb-6"
        >
          {announcementsLoading ? (
            <div className="mx-auto aspect-[16/10] w-4/5 animate-pulse rounded-2xl bg-gray-200/70 sm:aspect-[21/9] sm:w-[68%]" />
          ) : (
            <AnnouncementCarousel
              compact
              items={announcements}
              empty={
                <div className="portal-surface border-dashed px-6 py-6 text-center">
                  <Megaphone className="mx-auto h-7 w-7 text-gray-300" />
                  <p className="mt-2 text-sm text-gray-500">No announcements right now.</p>
                </div>
              }
            />
          )}
        </motion.div>

        <SystemsDirectory launcher={launcher} />
        </div>
        <motion.div
          initial={{ opacity: 0, x: 12 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.5, delay: 0.15, ease }}
          className="space-y-4"
        >
          <TmsTasksPanel />
          <DevDiariesPanel />
          <OnlinePanel currentUserId={profile?.id} />
          <SharedCalendar canManage={canManage} />
          <NoticeBoard canManage={canManage} />
        </motion.div>
        </div>
      </main>
    </PortalLayout>
  );
}
