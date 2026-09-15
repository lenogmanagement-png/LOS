import type { ReactNode } from "react";
import { Link } from "wouter";
import type { LucideIcon } from "lucide-react";
import type { Profile } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { AccountMenu } from "@/components/account-menu";

// Brand bar across the top of every signed-in screen: logo on the left, page links and the account menu on the right.
export function TopBar({ profile, children }: { profile?: Profile; children?: ReactNode }) {
  return (
    <header className="sticky top-0 z-40 bg-[#0D7259] text-white shadow-sm">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4">
        <Link href="/app" className="flex min-w-0 items-center gap-3 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70">
          {/* The logo is green on transparent, so it sits on a white badge to stay visible on the green bar. */}
          <span className="flex h-10 shrink-0 items-center rounded-md bg-white px-2">
            <img src="/logo.png" alt="Lenog" className="h-7 object-contain" />
          </span>
          <span className="hidden truncate font-medium md:inline">Lenog Operating System</span>
        </Link>
        <nav className="flex shrink-0 items-center gap-1 sm:gap-2">
          {children}
          <AccountMenu profile={profile} />
        </nav>
      </div>
    </header>
  );
}

export function TopBarIconLink({ href, label, icon: Icon }: { href: string; label: string; icon: LucideIcon }) {
  return (
    <Button asChild variant="ghost" size="icon" className="h-10 w-10 text-white hover:bg-white/15 hover:text-white">
      <Link href={href} aria-label={label} title={label}><Icon className="h-5 w-5" /></Link>
    </Button>
  );
}

export function TopBarLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Button asChild variant="ghost" className="px-2 text-white hover:bg-white/15 hover:text-white sm:px-4">
      <Link href={href}>{children}</Link>
    </Button>
  );
}
