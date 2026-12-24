import { useState } from "react";
import { BookOpenCheck, BookUser, CalendarDays, FileText, House, LayoutGrid, Menu, MessagesSquare, type LucideIcon } from "lucide-react";
import { Link, useLocation, useRouter } from "wouter";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

type PortalPage = { href: string; label: string; icon: LucideIcon; shortLabel?: string };

const mainPages: PortalPage[] = [
  { href: "/app", label: "Main Page", shortLabel: "Home", icon: House },
  { href: "/all-systems", label: "All Systems", shortLabel: "Systems", icon: LayoutGrid },
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/message", label: "Message", icon: MessagesSquare },
];
const otherPages: PortalPage[] = [
  { href: "/general-info", label: "General info", icon: FileText },
  { href: "/hr", label: "HR", icon: BookUser },
  { href: "/dev-diaries", label: "Max Dev Diaries", icon: BookOpenCheck },
];

// Signed-in pages that are not in the navigation, so the top bar can still name them.
const otherTitles: Record<string, string> = {
  "/admin": "Superadmin Portal",
  "/account": "Account profile",
  "/account/password": "Reset password",
  "/account/request-access": "Request access",
  "/manage/announcements": "Announcements",
};

function useCurrentPath() {
  const [location] = useLocation();
  return location.replace(/\/$/, "");
}

/** The name of the page on screen, shown in the top bar. */
export function usePageTitle() {
  const path = useCurrentPath();
  return [...mainPages, ...otherPages].find(page => page.href === path)?.label ?? otherTitles[path] ?? "Lenog Portal";
}

export function PortalBrand({ className, onDark = false, markOnly = false, onNavigate }: {
  className?: string;
  onDark?: boolean;
  markOnly?: boolean;
  onNavigate?: () => void;
}) {
  const { base } = useRouter();
  return (
    <Link href="/app" onClick={onNavigate} aria-label={markOnly ? "Lenog Portal" : undefined}
      className={cn("flex min-w-0 items-center gap-2 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2",
        onDark ? "text-white focus-visible:outline-[#6de1ba]" : "text-foreground focus-visible:outline-primary", className)}>
      <img src={`${base}/lenog-mark.png`} alt="" className={cn("shrink-0 object-contain", markOnly && onDark ? "size-11" : "size-7")} />
      {!markOnly && <span className="truncate text-[13px] font-bold">Lenog Portal</span>}
    </Link>
  );
}

// `rail` is the slim sidebar (icon above its name); without it the pages are a plain list, as in the phone drawer.
export function PortalNavigation({ rail = false, onNavigate }: { rail?: boolean; onNavigate?: () => void }) {
  const currentPath = useCurrentPath();
  const links = (pages: PortalPage[]) => pages.map(({ href, label, icon: Icon }) => (
    <Link
      key={href}
      href={href}
      data-tour={`nav:${href}`}
      aria-current={currentPath === href ? "page" : undefined}
      onClick={onNavigate}
      className={cn("portal-sidebar-link flex items-center transition-colors", rail
        ? "min-h-15 flex-col justify-center gap-1.5 px-1 py-2 text-center text-xs font-medium"
        : "min-h-11 gap-3 rounded-xl px-3 text-sm font-medium")}
    >
      <Icon className="size-5 shrink-0" strokeWidth={1.8} aria-hidden />
      <span className="min-w-0">{label}</span>
    </Link>
  ));
  return (
    <nav aria-label="Portal pages" className={rail ? undefined : "space-y-1"}>
      <div role="group" aria-label="Main" className={rail ? undefined : "space-y-1"}>{links(mainPages)}</div>
      <div role="group" aria-label="Other portal pages" className={rail ? undefined : "space-y-1 border-t border-white/10 pt-1"}>{links(otherPages)}</div>
    </nav>
  );
}

// Phones: the main pages sit in a bar at the bottom, and More opens the full list.
export function PortalTabBar() {
  const currentPath = useCurrentPath();
  const [open, setOpen] = useState(false);
  const tab = "portal-tab flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 px-0.5 text-xs font-medium";
  return (
    <div className="portal-sidebar portal-tab-bar fixed inset-x-0 bottom-0 z-40 flex pb-[env(safe-area-inset-bottom)] md:hidden">
      <nav aria-label="Main pages" className="flex min-w-0 flex-[4]">
        {mainPages.map(({ href, label, shortLabel, icon: Icon }) => (
          <Link key={href} href={href} data-tour={`tab:${href}`} aria-current={currentPath === href ? "page" : undefined} className={tab}>
            <Icon className="size-5 shrink-0" strokeWidth={1.8} aria-hidden />
            <span className="max-w-full truncate">{shortLabel ?? label}</span>
          </Link>
        ))}
      </nav>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <button type="button" aria-label="More portal pages" className={tab}>
            <Menu className="size-5 shrink-0" strokeWidth={1.8} aria-hidden />
            <span>More</span>
          </button>
        </SheetTrigger>
        <SheetContent side="left" className="portal-sidebar w-[min(85vw,17rem)] overflow-y-auto p-3 [&>button]:text-white [&>button]:focus:ring-[hsl(var(--sidebar-ring))]">
          <SheetTitle className="sr-only">Portal pages</SheetTitle>
          <SheetDescription className="sr-only">Navigate between Lenog Portal pages.</SheetDescription>
          <div className="mb-3 flex min-h-9 items-center border-b border-white/10 pb-2 pl-1 pr-10">
            <PortalBrand onDark onNavigate={() => setOpen(false)} />
          </div>
          <PortalNavigation onNavigate={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
    </div>
  );
}
