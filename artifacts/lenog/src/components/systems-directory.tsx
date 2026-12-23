import { useState } from "react";
import { useAuth } from "@clerk/react";
import { AppWindow } from "lucide-react";
import { getListAccountSystemsQueryKey, launchAccountSystem, useListAccountSystems, type AccountSystem } from "@workspace/api-client-react";
import { RequestAccessDialog } from "@/components/request-access-dialog";
import { SystemCard } from "@/components/system-card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useHomepagePreferences } from "@/hooks/use-homepage-preferences";
import type { usePortalLaunch } from "@/hooks/use-portal-launch";

const systemsKey = getListAccountSystemsQueryKey();
const grid = "grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-3";
// Simple view tiles are square: two across on a phone, then as many tiles of at least 10rem as fit.
const simpleGrid = "grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(10rem,1fr))]";

export function SystemsDirectory({ launcher: { launch, launchingKey }, allOnly = false }: {
  launcher: ReturnType<typeof usePortalLaunch>;
  allOnly?: boolean;
}) {
  const { userId } = useAuth();
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [requestFor, setRequestFor] = useState<AccountSystem | null>(null);
  const catalog = useListAccountSystems({ query: { queryKey: systemsKey } });
  const systems = catalog.data ?? [];
  const preferences = useHomepagePreferences(userId ?? undefined, true);
  const tab = allOnly ? "all" : preferences.tab;
  const simple = preferences.systemsView === "simple";
  const preferenceControlsDisabled = !preferences.isSuccess || preferences.busy;
  const isPinned = (system: AccountSystem) => system.hasAccess && preferences.pinnedIds.has(system.id);
  // Preserve the API's name order within each group, including the existing access-first order.
  const ordered = systems.filter(system => tab === "all" || isPinned(system))
    .sort((a, b) => Number(isPinned(b)) - Number(isPinned(a)) || Number(b.hasAccess) - Number(a.hasAccess));
  const openable = systems.filter(system => system.hasAccess).length;

  let cards;
  if (catalog.isLoading) {
    cards = simple ? (
      <div className={simpleGrid}>
        {[0, 1, 2, 3].map(index => (
          <div key={index} className="portal-surface flex aspect-square flex-col gap-2 p-3">
            <div className="size-10 animate-pulse rounded-xl bg-gray-100" />
            <div className="h-4 w-2/3 animate-pulse rounded bg-gray-100" />
            <div className="mt-auto h-10 w-full animate-pulse rounded-xl bg-gray-100" />
          </div>
        ))}
      </div>
    ) : (
      <div className={`${grid} gap-4`}>
        {[0, 1, 2].map(index => (
          <div key={index} className="portal-surface overflow-hidden">
            <div className="aspect-[16/10] animate-pulse bg-gray-100" />
            <div className="space-y-2 p-4">
              <div className="h-4 w-1/2 animate-pulse rounded bg-gray-100" />
              <div className="h-3 w-3/4 animate-pulse rounded bg-gray-100" />
            </div>
          </div>
        ))}
      </div>
    );
  } else if (catalog.isError && !catalog.data) {
    cards = (
      <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-red-700">
        Unable to load systems. <Button variant="outline" size="sm" onClick={() => void catalog.refetch()}>Retry systems</Button>
      </div>
    );
  } else if (tab === "pinned" && ordered.length === 0) {
    cards = (
      <div className="portal-surface border-dashed p-8 text-center">
        <p className="text-sm text-gray-500">No pinned systems yet. Visit All Systems to pin your frequently used systems.</p>
        <Button variant="outline" className="mt-4" disabled={preferences.busy} onClick={() => preferences.change({ tab: "all" })}>All Systems</Button>
      </div>
    );
  } else if (ordered.length === 0) {
    cards = (
      <div className="portal-surface border-dashed p-8 text-center">
        <AppWindow className="mx-auto h-8 w-8 text-gray-300" />
        <p className="mt-3 text-sm text-gray-500">No systems are connected to Lenog yet.</p>
      </div>
    );
  } else {
    cards = (
      <div className={simple ? simpleGrid : `${grid} gap-4`}>
        {ordered.map((system, index) => (
          <SystemCard
            key={system.id}
            index={index}
            system={system}
            simple={simple}
            expanded={expandedId === system.id}
            onToggle={() => setExpandedId(current => current === system.id ? null : system.id)}
            onRequestAccess={() => setRequestFor(system)}
            onLaunch={() => void launch(`system-${system.id}`, (simple && system.simpleViewName) || system.name, () => launchAccountSystem(system.id), systemsKey)}
            launching={launchingKey === `system-${system.id}`}
            pinned={isPinned(system)}
            pinDisabled={preferenceControlsDisabled}
            onPin={() => preferences.change({ systemId: system.id, pinned: !isPinned(system) })}
          />
        ))}
      </div>
    );
  }

  const Heading = allOnly ? "h1" : "h2";
  const directory = (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div>
          <Heading id="systems-heading" className="text-xl font-bold tracking-tight text-foreground">{allOnly ? "All Systems" : "Your systems"}</Heading>
          <div className="flex min-h-5 flex-wrap items-center gap-x-3 text-[13px] text-gray-600">
            {systems.length > 0 && (
              <p data-tour="systems-count">
                <strong className="font-bold text-primary">{openable}</strong> available to you, <strong className="font-bold text-foreground">{systems.length}</strong> in total
              </p>
            )}
            <div role="status" aria-live="polite">
              {preferences.isPending ? "Loading your preferences…" : preferences.busy ? "Saving preferences…" : preferences.saved && !preferences.saveError ? "Preferences saved." : ""}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          {!allOnly && (
            <TabsList aria-label="System views" className="h-10 max-w-full">
              <TabsTrigger value="pinned" disabled={preferenceControlsDisabled} className="h-8 data-[state=active]:text-[#0D7259]">My Pinned Systems</TabsTrigger>
              <TabsTrigger value="all" disabled={preferenceControlsDisabled} className="h-8 data-[state=active]:text-[#0D7259]">All Systems</TabsTrigger>
            </TabsList>
          )}
          <div className="flex min-h-10 items-center gap-2 text-[13px]">
            <span aria-hidden className={simple ? "text-gray-600" : "font-semibold text-[#0D7259]"}>Detailed view</span>
            <Switch id="simple-systems-view" checked={simple} disabled={preferenceControlsDisabled}
              onCheckedChange={checked => preferences.change({ systemsView: checked ? "simple" : "detailed" })}
              className="data-[state=checked]:bg-[#0D7259]" />
            <label htmlFor="simple-systems-view" className={simple ? "font-semibold text-[#0D7259]" : "text-gray-600"}>Simple view</label>
          </div>
        </div>
      </div>
      {preferences.isError && <div role="alert" className="mb-4 text-sm text-red-700">Unable to load your preferences. You can still open your systems. <Button variant="outline" size="sm" onClick={() => void preferences.refetch()}>Try again</Button></div>}
      {preferences.saveError && <p role="alert" className="mb-4 text-sm text-red-700">Unable to save your change. Your saved preferences have been restored. Please try again.</p>}
      {allOnly ? cards : ["pinned", "all"].map(view => (
        <TabsContent key={view} value={view} forceMount hidden={tab !== view} className="mt-0">
          {tab === view && cards}
        </TabsContent>
      ))}
    </>
  );

  return (
    <section aria-labelledby="systems-heading" className="rounded-2xl border border-card-border bg-card p-3.5 shadow-[0_18px_36px_-26px_rgb(7_26_24/0.6)] sm:p-5">
      {allOnly ? directory : <Tabs value={tab} onValueChange={value => preferences.change({ tab: value as "all" | "pinned" })}>{directory}</Tabs>}
      <RequestAccessDialog system={requestFor} onClose={() => setRequestFor(null)} />
    </section>
  );
}
