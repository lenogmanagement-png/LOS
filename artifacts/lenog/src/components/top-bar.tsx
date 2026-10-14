import type { ReactNode } from "react";
import { Link } from "wouter";
import type { LucideIcon } from "lucide-react";
import type { Profile } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { AccountMenu } from "@/components/account-menu";
import { usePresenceHeartbeat } from "@/hooks/use-presence-heartbeat";
import { SystemSwitcher } from "@/components/system-switcher";

// Brand bar across the top of every signed-in screen: logo on the left, page links and the account menu on the right.
export function TopBar({ profile, children }: { profile?: Profile; children?: ReactNode }) {
  // Every signed-in screen has the top bar, so this is where people are marked as online.
  usePresenceHeartbeat(!!profile);
  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-gradient-to-r from-[#0D7259] via-[#0D7259] to-[#0A6450] text-white shadow-[0_10px_30px_-18px_rgb(0_0_0/0.45)]">
      <div className="flex h-16 w-full items-center justify-between gap-3 px-4 sm:px-6">
        <Link href="/app" className="group flex min-w-0 items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70">
          {/* The logo is green on transparent, so it sits on a white badge to stay visible on the green bar. */}
          <span className="flex h-10 shrink-0 items-center rounded-xl bg-white px-2.5 shadow-sm ring-1 ring-black/5 transition-transform duration-200 group-hover:scale-[1.03] group-active:scale-95">
            <img src="/logo.png" alt="Lenog" className="h-7 object-contain" />
          </span>
          <span className="hidden truncate text-[15px] font-semibold tracking-tight md:inline">Lenog PORTAL</span>
        </Link>
        <nav className="flex shrink-0 items-center gap-1 sm:gap-2">
          {children}
          {profile && <SystemSwitcher />}
          <AccountMenu profile={profile} />
        </nav>
      </div>
    </header>
  );
}

export function TopBarIconLink({ href, label, icon: Icon }: { href: string; label: string; icon: LucideIcon }) {
  return (
    <Button asChild variant="ghost" size="icon" className="h-10 w-10 rounded-full text-white hover:bg-white/15 hover:text-white">
      <Link href={href} aria-label={label} title={label}><Icon className="h-5 w-5" /></Link>
    </Button>
  );
}

// On small screens only the icon shows, so several links still fit beside the account button.
export function TopBarLink({ href, children, icon: Icon }: { href: string; children: ReactNode; icon?: LucideIcon }) {
  return (
    <Button asChild variant="ghost" className="rounded-full px-3 text-white hover:bg-white/15 hover:text-white sm:px-4">
      <Link href={href} aria-label={Icon ? String(children) : undefined}>
        {Icon && <Icon className="h-4 w-4" />}
        <span className={Icon ? "hidden sm:inline" : undefined}>{children}</span>
      </Link>
    </Button>
  );
}
