import { useState, type ReactNode } from "react";
import type { Profile } from "@workspace/api-client-react";
import { AccountMenu } from "@/components/account-menu";
import { PortalBrand, PortalNavigation, PortalTabBar } from "@/components/portal-navigation";
import { TopBar } from "@/components/top-bar";
import { cn } from "@/lib/utils";

const sidebarPreferenceKey = "lenog-portal-sidebar-hidden";

function readSidebarVisibility() {
  try {
    return window.localStorage.getItem(sidebarPreferenceKey) !== "true";
  } catch {
    return true;
  }
}

export function PortalLayout({ profile, actions, children }: {
  profile?: Profile;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const [sidebarVisible, setSidebarVisible] = useState(readSidebarVisibility);

  function toggleSidebar() {
    const next = !sidebarVisible;
    setSidebarVisible(next);
    try {
      window.localStorage.setItem(sidebarPreferenceKey, String(!next));
    } catch {
      // The toggle still works when browser storage is disabled.
    }
  }

  return (
    <div className={cn("portal-workspace grid min-h-dvh grid-cols-[minmax(0,1fr)]", sidebarVisible && "md:grid-cols-[5.75rem_minmax(0,1fr)]")}>
      <aside id="portal-sidebar" className={cn("portal-sidebar hidden", sidebarVisible && "md:block")}>
        <div className="sticky top-0 flex h-dvh flex-col">
          <PortalBrand onDark markOnly className="mx-auto mt-3 shrink-0" />
          <div className="min-h-0 flex-1 overflow-y-auto py-3 [scrollbar-width:none]">
            <AccountMenu profile={profile} rail />
            <PortalNavigation rail />
          </div>
        </div>
      </aside>
      {/* Room at the bottom on phones, so the tab bar never covers the end of a page. */}
      <div className="portal-canvas min-w-0 pb-[calc(3.5rem+env(safe-area-inset-bottom))] md:pb-0">
        <TopBar profile={profile} sidebarVisible={sidebarVisible} onToggleSidebar={toggleSidebar}>{actions}</TopBar>
        {children}
      </div>
      <PortalTabBar />
    </div>
  );
}
