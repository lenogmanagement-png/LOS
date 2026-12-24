import type { ReactNode } from "react";
import { Link } from "wouter";
import { PanelLeftClose, PanelLeftOpen, type LucideIcon } from "lucide-react";
import type { Profile } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { AccountMenu } from "@/components/account-menu";
import { PortalBrand, usePageTitle } from "@/components/portal-navigation";
import { usePresenceHeartbeat } from "@/hooks/use-presence-heartbeat";
import { TutorialButton } from "@/tutorial/tutorial-launcher";
import { cn } from "@/lib/utils";

// Shared header for signed-in screens.
export function TopBar({ profile, children, sidebarVisible, onToggleSidebar }: {
  profile?: Profile;
  children?: ReactNode;
  sidebarVisible: boolean;
  onToggleSidebar: () => void;
}) {
  // Every signed-in screen has the top bar, so this is where people are marked as online.
  usePresenceHeartbeat(!!profile);
  const pageTitle = usePageTitle();
  const toggleLabel = sidebarVisible ? "Hide sidebar" : "Show sidebar";
  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-card/90 shadow-[0_1px_0_hsl(var(--foreground)/0.02)] backdrop-blur-xl supports-[backdrop-filter]:bg-card/70">
      <div className="flex h-[calc(3.5rem-1px)] w-full items-center justify-between gap-3 px-4">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label={toggleLabel}
            title={toggleLabel}
            aria-controls="portal-sidebar"
            aria-expanded={sidebarVisible}
            onClick={onToggleSidebar}
            className="hidden size-9 shrink-0 text-muted-foreground hover:bg-muted hover:text-foreground md:inline-flex"
          >
            {sidebarVisible ? <PanelLeftClose className="size-4" aria-hidden /> : <PanelLeftOpen className="size-4" aria-hidden />}
          </Button>
          <PortalBrand markOnly className={cn("shrink-0", sidebarVisible && "md:hidden")} />
          <span className="truncate text-[15px] font-semibold text-foreground">{pageTitle}</span>
        </div>
        <nav aria-label="Portal tools" className="flex shrink-0 items-center gap-1 sm:gap-2">
          {children}
          <TutorialButton />
          {/* The sidebar holds the account menu; it moves here on phones and while the sidebar is hidden. */}
          <div className={cn(sidebarVisible && "md:hidden")}><AccountMenu profile={profile} /></div>
        </nav>
      </div>
    </header>
  );
}

export function TopBarIconLink({ href, label, icon: Icon }: { href: string; label: string; icon: LucideIcon }) {
  return (
    <Button asChild variant="ghost" size="icon" className="size-8 text-muted-foreground hover:bg-muted hover:text-foreground">
      <Link href={href} aria-label={label} title={label}><Icon className="size-4" aria-hidden /></Link>
    </Button>
  );
}

// On small screens only the icon shows, so several links still fit beside the account button.
export function TopBarLink({ href, children, icon: Icon }: { href: string; children: ReactNode; icon?: LucideIcon }) {
  return (
    <Button asChild variant="ghost" size="sm" className="h-8 gap-1.5 px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground">
      <Link href={href} aria-label={Icon ? String(children) : undefined}>
        {Icon && <Icon className="h-4 w-4" />}
        <span className={Icon ? "hidden sm:inline" : undefined}>{children}</span>
      </Link>
    </Button>
  );
}
