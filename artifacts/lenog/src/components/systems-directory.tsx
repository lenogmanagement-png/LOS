import { useState } from "react";
import { useAuth } from "@clerk/react";
import { motion } from "framer-motion";
import { AppWindow } from "lucide-react";
import { getListAccountSystemsQueryKey, launchAccountSystem, useListAccountSystems, type AccountSystem } from "@workspace/api-client-react";
import { RequestAccessDialog } from "@/components/request-access-dialog";
import { SystemCard } from "@/components/system-card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useHomepagePreferences } from "@/hooks/use-homepage-preferences";
import type { usePortalLaunch } from "@/hooks/use-portal-launch";
import { ease } from "@/lib/motion";

const systemsKey = getListAccountSystemsQueryKey();
const grid = "grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-3";
// Simple view tiles are square: two across on a phone, then as many tiles of at least 12.5rem as fit.
const simpleGrid = "grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(12.5rem,1fr))]";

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
  const Heading = allOnly ? "h1" : "h2";

  let cards;
  if (catalog.isLoading) {
    cards = simple ? (
      <div className={simpleGrid}>
        {[0, 1, 2, 3].map(index => (
          <div key={index} className="portal-surface flex aspect-square flex-col items-center gap-2 p-3 sm:gap-3 sm:p-4">
            <div className="mt-auto size-9 animate-pulse rounded-xl bg-gray-100 sm:size-14 sm:rounded-2xl" />
            <div className="mb-auto h-4 w-2/3 animate-pulse rounded bg-gray-100" />
            <div className="h-9 w-full animate-pulse rounded-xl bg-gray-100 sm:h-10" />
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

  const directory = (
    <>
      <div className={`mb-4 flex flex-wrap items-center gap-3 ${allOnly ? "justify-end" : "justify-between"}`}>
        {!allOnly && (
          <TabsList aria-label="System views" className="max-w-full">
            <TabsTrigger value="all" disabled={preferenceControlsDisabled} className="data-[state=active]:text-[#0D7259]">All Systems</TabsTrigger>
            <TabsTrigger value="pinned" disabled={preferenceControlsDisabled} className="data-[state=active]:text-[#0D7259]">My Pinned Systems</TabsTrigger>
          </TabsList>
        )}
        <div className="flex items-center gap-2 text-sm">
          <span aria-hidden className={simple ? "text-gray-500" : "font-medium text-[#0D7259]"}>Detailed view</span>
          <Switch id="simple-systems-view" checked={simple} disabled={preferenceControlsDisabled}
            onCheckedChange={checked => preferences.change({ systemsView: checked ? "simple" : "detailed" })}
            className="data-[state=checked]:bg-[#0D7259]" />
          <label htmlFor="simple-systems-view" className={simple ? "font-medium text-[#0D7259]" : "text-gray-500"}>Simple view</label>
        </div>
      </div>
      <div role="status" aria-live="polite" className="mb-3 text-sm text-gray-500">
        {preferences.isPending ? "Loading your preferences…" : preferences.busy ? "Saving preferences…" : preferences.saved && !preferences.saveError ? "Preferences saved." : ""}
      </div>
      {preferences.isError && <div role="alert" className="mb-4 text-sm text-red-700">Unable to load your preferences. You can still open your systems. <Button variant="outline" size="sm" onClick={() => void preferences.refetch()}>Try again</Button></div>}
      {preferences.saveError && <p role="alert" className="mb-4 text-sm text-red-700">Unable to save your change. Your saved preferences have been restored. Please try again.</p>}
      {allOnly ? cards : ["all", "pinned"].map(view => (
        <TabsContent key={view} value={view} forceMount hidden={tab !== view}>
          {tab === view && cards}
        </TabsContent>
      ))}
    </>
  );

  return (
    <section aria-labelledby="systems-heading">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, delay: 0.1, ease }}
        className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"
      >
        <div>
          <Heading id="systems-heading" className="text-[22px] font-bold tracking-tight text-foreground">{allOnly ? "All Systems" : "Your systems"}</Heading>
          <p className="mt-1.5 text-sm text-gray-500">Open a system or request access below.{!simple && " Click a card to see details."}</p>
        </div>
        {systems.length > 0 && (
          <div className="flex gap-2">
            <StatPill value={openable} label="available to you" accent />
            <StatPill value={systems.length} label="systems in total" />
          </div>
        )}
      </motion.div>
      {allOnly ? directory : <Tabs value={tab} onValueChange={value => preferences.change({ tab: value as "all" | "pinned" })}>{directory}</Tabs>}
      <RequestAccessDialog system={requestFor} onClose={() => setRequestFor(null)} />
    </section>
  );
}

function StatPill({ value, label, accent }: { value: number; label: string; accent?: boolean }) {
  return (
    <div className={`portal-surface px-3 py-2 ${accent ? "border-primary/15 bg-primary/5" : ""}`}>
      <div className={`font-display text-2xl font-extrabold leading-none tabular-nums ${accent ? "text-primary" : "text-foreground"}`}>{value}</div>
      <div className="mt-1 text-xs text-gray-500">{label}</div>
    </div>
  );
}
