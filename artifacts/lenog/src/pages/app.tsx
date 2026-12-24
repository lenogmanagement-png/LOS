import { useEffect } from "react";
import { useAuth, useClerk } from "@clerk/react";
import { Link, useLocation } from "wouter";
import { motion } from "framer-motion";
import { Megaphone, ShieldCheck } from "lucide-react";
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
import { AnnouncementRow } from "@/components/announcement-row";
import { GettingStarted } from "@/components/getting-started";
import { HrCard } from "@/components/hr-card";
import { PhoneAppCard } from "@/components/phone-app-card";
import { WelcomeBanner } from "@/components/welcome-banner";
import { SystemsDirectory } from "@/components/systems-directory";
import { usePortalLaunch } from "@/hooks/use-portal-launch";
import { canManageAnnouncements } from "@/lib/roles";
import { ease } from "@/lib/motion";
import { useQueryClient } from "@tanstack/react-query";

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
      <main className="w-full pb-8 sm:pb-10">
        <WelcomeBanner firstName={profile?.fullName.split(" ")[0]}>
          {shortcuts.data?.map(shortcut => {
            const key = `shortcut-${shortcut.slot}`;
            const opening = launchingKey === key;
            return (
              <Button
                key={shortcut.slot}
                type="button"
                variant="outline"
                className="h-auto min-h-10 min-w-0 rounded-[20px] border-white/35 bg-[#071A18]/45 px-4 py-1.5 text-left text-[13px] font-semibold text-white hover:border-white/60 hover:bg-white/15 hover:text-white focus-visible:ring-[#6DE1BA] disabled:opacity-70"
                disabled={shortcut.status !== "ready" || launchingKey !== null}
                onClick={() => void launch(key, shortcut.label, () => launchHomepageShortcut(shortcut.slot), getListHomepageShortcutsQueryKey(), true)}
              >
                <span className="min-w-0 whitespace-normal break-words">
                  <span className="block">{shortcut.label}</span>
                  {opening && <span className="block text-xs font-normal">Opening…</span>}
                  {shortcut.status === "unconfigured" && <span className="block text-xs font-normal">Setup required</span>}
                  {shortcut.status === "unavailable" && <span className="block text-xs font-normal">Unavailable</span>}
                </span>
              </Button>
            );
          })}
          {shortcuts.isPending && <p className="text-sm text-[#DDEEE9]" role="status">Loading shortcuts…</p>}
          {shortcuts.isError && <div className="flex flex-wrap items-center gap-2 text-sm text-[#DDEEE9]" role="alert">
            Unable to load shortcuts. <Button variant="outline" size="sm" className="text-foreground" onClick={() => void shortcuts.refetch()}>Retry shortcuts</Button>
          </div>}
        </WelcomeBanner>

        {/* The first cards sit over the lower edge of the banner. Tasks and people online are on the right, or below on smaller screens. */}
        <div className="relative -mt-14 grid gap-5 px-4 sm:px-6 lg:px-7 xl:grid-cols-[minmax(0,1fr)_21rem] xl:items-start">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease }}
            className="min-w-0 space-y-6"
          >
            <SystemsDirectory launcher={launcher} />
            {/* Superadmins only until the app is tried on real phones. Then show it to everyone. */}
            {profile?.role === "superadmin" && <PhoneAppCard />}

            {announcementsLoading ? (
              <div className="h-56 animate-pulse rounded-[20px] bg-gray-200/70" />
            ) : (
              <AnnouncementRow
                items={announcements}
                title={<h2 className="text-xl font-bold tracking-tight text-foreground">What's new</h2>}
                action={canManage && (
                  <Button asChild variant="outline" size="sm" className="h-10">
                    <Link href="/manage/announcements"><Megaphone className="h-4 w-4" />Manage announcements</Link>
                  </Button>
                )}
                empty={
                  <div className="portal-surface border-dashed px-6 py-6 text-center">
                    <Megaphone className="mx-auto h-7 w-7 text-gray-300" />
                    <p className="mt-2 text-sm text-gray-500">No announcements right now.</p>
                  </div>
                }
              />
            )}

            <GettingStarted />
            <HrCard />

            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(16.5rem,100%),1fr))] gap-5">
              <DevDiariesPanel />
              <SharedCalendar canManage={canManage} />
              <NoticeBoard canManage={canManage} />
            </div>
          </motion.div>
          <motion.aside
            aria-label="Your day"
            initial={{ opacity: 0, x: 12 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.5, delay: 0.15, ease }}
            className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(18rem,100%),1fr))] items-start gap-5"
          >
            <TmsTasksPanel />
            <OnlinePanel currentUserId={profile?.id} />
          </motion.aside>
        </div>
      </main>
    </PortalLayout>
  );
}
