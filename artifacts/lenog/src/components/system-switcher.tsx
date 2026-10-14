import { useState } from "react";
import { Link } from "wouter";
import { ArrowRightLeft, Loader2 } from "lucide-react";
import { getListNavigationSystemsQueryKey, useListNavigationSystems } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { useSwitchSystemAvailability } from "@/hooks/use-switch-system-availability";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function SystemSwitcher() {
  const [open, setOpen] = useState(false);
  const availability = useSwitchSystemAvailability();
  const catalog = useListNavigationSystems({
    query: { queryKey: getListNavigationSystemsQueryKey(), enabled: open && availability.data?.enabled === true && !availability.isError && !availability.isFetching, staleTime: 0, gcTime: 0, retry: false },
    request: { cache: "no-store" },
  });

  if (!availability.data?.enabled || availability.isError || availability.isFetching) return null;

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-10 gap-2 rounded-full px-3 text-white hover:bg-white/15 hover:text-white" aria-label="Switch System">
          <ArrowRightLeft className="h-4 w-4" />
          <span className="hidden sm:inline">Switch System</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="w-64 rounded-xl p-1.5">
        <DropdownMenuLabel>Switch System</DropdownMenuLabel>
        {catalog.isFetching || catalog.isPending ? (
          <div role="status" className="flex items-center gap-2 px-2 py-3 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading systems…</div>
        ) : catalog.isError ? (
          <div role="alert" className="space-y-2 px-2 py-3 text-sm">
            <p>Unable to load your systems.</p>
            <Button variant="outline" size="sm" onClick={() => void catalog.refetch()}>Try again</Button>
          </div>
        ) : catalog.data?.length ? catalog.data.map(system => (
          <DropdownMenuItem key={system.id} asChild className="cursor-pointer">
            <Link href={`/switch-system/${system.id}`}>{system.name}</Link>
          </DropdownMenuItem>
        )) : (
          <p className="px-2 py-3 text-sm text-muted-foreground">No systems are available to you.</p>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
