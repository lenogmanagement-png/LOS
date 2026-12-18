import { useState } from "react";
import { BookOpenCheck, CalendarDays, ChevronRight, FileText, House, LayoutGrid, Menu, MessagesSquare, PanelsTopLeft, type LucideIcon } from "lucide-react";
import { Link, useLocation, useRouter } from "wouter";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

const mainPages = [
  { href: "/app", label: "Main Page", icon: House },
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/message", label: "Message", icon: MessagesSquare },
];
const otherPages = [
  { href: "/general-info", label: "General info", icon: FileText },
  { href: "/all-systems", label: "All Systems", icon: LayoutGrid },
  { href: "/dev-diaries", label: "Max Dev Diaries", icon: BookOpenCheck },
];

export function PortalBrand({ className, onDark = false, onNavigate }: {
  className?: string;
  onDark?: boolean;
  onNavigate?: () => void;
}) {
  const { base } = useRouter();
  return (
    <Link href="/app" onClick={onNavigate}
      className={cn("flex min-w-0 items-center gap-2 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2",
        onDark ? "text-white focus-visible:outline-[#6de1ba]" : "text-foreground focus-visible:outline-primary", className)}>
      <img src={`${base}/lenog-mark.png`} alt="" className="size-7 shrink-0 object-contain" />
      <span className="truncate text-[13px] font-bold">Lenog Portal</span>
    </Link>
  );
}

export function PortalNavigation({ onNavigate }: { onNavigate?: () => void }) {
  const [location] = useLocation();
  const currentPath = location.replace(/\/$/, "");
  return (
    <nav aria-label="Portal pages" className="space-y-3 text-[13px]">
      <div role="group" aria-label="Main" className="rounded-2xl border border-white/10 bg-white/[0.035] p-1.5">
        <p className="flex items-center gap-2.5 px-2.5 pt-2 pb-2.5 font-semibold text-[#edf8f5]">
          <PanelsTopLeft className="size-4 shrink-0 text-[#b6d1ca]" aria-hidden /> Main
        </p>
        <div className="space-y-0.5">
          {mainPages.map(page => <PageLink key={page.href} {...page} active={currentPath === page.href} onNavigate={onNavigate} />)}
        </div>
      </div>
      <div role="group" aria-label="Other portal pages" className="space-y-2">
        {otherPages.map(page => <PageLink key={page.href} {...page} active={currentPath === page.href} onNavigate={onNavigate} boxed />)}
      </div>
    </nav>
  );
}

function PageLink({ href, label, icon: Icon, active, boxed, onNavigate }: {
  href: string;
  label: string;
  icon: LucideIcon;
  active: boolean;
  boxed?: boolean;
  onNavigate?: () => void;
}) {
  return (
    <Link
      href={href}
      data-tour={`nav:${href}`}
      aria-current={active ? "page" : undefined}
      onClick={onNavigate}
      className={cn(
        "portal-sidebar-link flex items-center gap-2.5 rounded-xl border border-transparent px-2.5 transition-colors",
        boxed && "rounded-2xl border-white/10 bg-white/[0.045] px-3 font-medium",
      )}
    >
      <Icon className="size-4 shrink-0 text-[#b6d1ca]" aria-hidden />
      <span className="min-w-0 flex-1">{label}</span>
      {boxed && <ChevronRight className="size-3.5 shrink-0 text-[#b6d1ca]" aria-hidden />}
    </Link>
  );
}

export function PortalNavigationDrawer() {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button type="button" size="icon" variant="ghost" aria-label="Open portal navigation"
          className="size-8 shrink-0 text-muted-foreground hover:bg-muted hover:text-foreground lg:hidden">
          <Menu className="size-4" aria-hidden />
        </Button>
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
  );
}
