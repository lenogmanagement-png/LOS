import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getListAuditLogQueryKey,
  getListHomepageShortcutsQueryKey,
  getListManagedHomepageShortcutsQueryKey,
  getListManagedSystemsQueryKey,
  useListManagedHomepageShortcuts,
  useListManagedSystems,
  useUpdateHomepageShortcut,
  type ManagedHomepageShortcut,
  type ManagedSystem,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";

export function HomepageShortcutsAdmin() {
  const shortcuts = useListManagedHomepageShortcuts({ query: { queryKey: getListManagedHomepageShortcutsQueryKey(), retry: false } });
  const systems = useListManagedSystems({ query: { queryKey: getListManagedSystemsQueryKey(), retry: false } });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Homepage shortcuts</CardTitle>
        <CardDescription>
          Set each button under the homepage greeting to open a connected system or an external link.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {shortcuts.isError || systems.isError ? (
          <div role="alert" className="flex items-center gap-3 text-sm">
            Unable to load shortcut settings.
            <Button size="sm" variant="outline" onClick={() => { void shortcuts.refetch(); void systems.refetch(); }}>Try again</Button>
          </div>
        ) : !shortcuts.data || !systems.data ? (
          <p role="status" className="text-sm text-gray-600">Loading shortcut settings…</p>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {shortcuts.data.map(shortcut => <ShortcutForm key={shortcut.slot} shortcut={shortcut} systems={systems.data} />)}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function ShortcutForm({ shortcut, systems }: { shortcut: ManagedHomepageShortcut; systems: ManagedSystem[] }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const update = useUpdateHomepageShortcut();
  const [draft, setDraft] = useState<{ label: string; destination: string; pagePath: string; externalUrl: string } | null>(null);
  const { slot } = shortcut;
  const savedDestination = shortcut.externalUrl ? "external" : String(shortcut.systemId ?? "");
  const settings = draft ?? { ...shortcut, destination: savedDestination };
  const { label, destination, pagePath, externalUrl } = settings;
  const isExternal = destination === "external";
  const systemId = destination && !isExternal ? Number(destination) : null;
  const changed = label.trim() !== shortcut.label || destination !== savedDestination ||
    pagePath.trim() !== shortcut.pagePath || externalUrl.trim() !== shortcut.externalUrl;

  function save() {
    update.mutate({ slot, data: { label, systemId, pagePath, externalUrl } }, {
      onSuccess: saved => {
        queryClient.setQueryData<ManagedHomepageShortcut[]>(getListManagedHomepageShortcutsQueryKey(),
          current => current?.map(item => item.slot === slot ? saved : item));
        setDraft(null);
        void queryClient.invalidateQueries({ queryKey: getListHomepageShortcutsQueryKey() });
        void queryClient.invalidateQueries({ queryKey: getListAuditLogQueryKey() });
        toast({ title: `Shortcut ${slot} saved` });
      },
      onError: error => toast({ title: "Could not save shortcut", description: error.message, variant: "destructive" }),
    });
  }

  return (
    <form onSubmit={event => { event.preventDefault(); save(); }}>
      <fieldset disabled={update.isPending} className="min-w-0 space-y-3 rounded-xl border px-4 pb-4">
        <legend className="px-1 text-sm font-semibold">Shortcut {slot}</legend>
        <div className="space-y-1">
          <Label htmlFor={`shortcut-label-${slot}`}>Button label</Label>
          <Input id={`shortcut-label-${slot}`} required maxLength={60} value={label}
            onChange={event => setDraft({ ...settings, label: event.target.value })} />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`shortcut-system-${slot}`}>Destination</Label>
          <select id={`shortcut-system-${slot}`} value={destination}
            className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            onChange={event => setDraft({ label, destination: event.target.value, pagePath: "", externalUrl: "" })}>
            <option value="">No destination</option>
            <option value="external">External link</option>
            {!!systems.length && <optgroup label="Connected systems">
              {systems.map(system => <option key={system.id} value={system.id}>{system.name}</option>)}
            </optgroup>}
          </select>
        </div>
        {isExternal && <div className="space-y-1">
          <Label htmlFor={`shortcut-url-${slot}`}>External URL</Label>
          <Input id={`shortcut-url-${slot}`} type="url" required value={externalUrl} placeholder="https://example.com" maxLength={2048}
            onChange={event => setDraft({ ...settings, externalUrl: event.target.value })} />
        </div>}
        {systemId !== null && <div className="space-y-1">
          <Label htmlFor={`shortcut-page-${slot}`}>Page path</Label>
          <Input id={`shortcut-page-${slot}`} value={pagePath} placeholder="/reports" maxLength={1024}
            aria-describedby={`shortcut-page-help-${slot}`}
            onChange={event => setDraft({ ...settings, pagePath: event.target.value })} />
          <p id={`shortcut-page-help-${slot}`} className="text-xs text-muted-foreground">
            Leave blank for the system’s default page. Specific pages require <code>returnTo</code> support.
          </p>
        </div>}
        <Button type="submit" size="sm" disabled={!changed || !label.trim() || (isExternal && !externalUrl.trim())}>
          {update.isPending ? "Saving…" : "Save shortcut"}
        </Button>
      </fieldset>
    </form>
  );
}
