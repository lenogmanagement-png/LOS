import { useState, type ReactNode } from "react";
import type { Profile } from "@workspace/api-client-react";
import { PortalBrand, PortalNavigation } from "@/components/portal-navigation";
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
    <div className={cn("portal-workspace grid min-h-dvh grid-cols-[minmax(0,1fr)]", sidebarVisible && "lg:grid-cols-[13.75rem_minmax(0,1fr)]")}>
      <aside id="portal-sidebar" className={cn("portal-sidebar hidden border-r", sidebarVisible && "lg:block")}>
        <div className="sticky top-0 flex h-dvh flex-col">
          <div className="flex h-14 shrink-0 items-center border-b border-white/10 px-3">
            <PortalBrand onDark />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-2 py-3">
            <PortalNavigation />
          </div>
        </div>
      </aside>
      <div className="portal-canvas min-w-0">
        <TopBar profile={profile} sidebarVisible={sidebarVisible} onToggleSidebar={toggleSidebar}>{actions}</TopBar>
        {children}
      </div>
    </div>
  );
}
