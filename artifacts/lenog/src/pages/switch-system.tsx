import { useEffect, useRef } from "react";
import { Link } from "wouter";
import { ArrowRight, Loader2 } from "lucide-react";
import { getListNavigationSystemsQueryKey, getResolveSystemLaunchQueryKey, useListNavigationSystems, useResolveSystemLaunch } from "@workspace/api-client-react";
import { AccountLayout } from "@/components/account-layout";
import { Button } from "@/components/ui/button";
import { useSwitchSystemAvailability } from "@/hooks/use-switch-system-availability";

function SwitchSystemGate({ systemId }: { systemId?: string }) {
  const availability = useSwitchSystemAvailability();
  if (availability.isPending || availability.isFetching) {
    return <div role="status" className="flex items-center gap-2 text-sm text-gray-600"><Loader2 className="h-4 w-4 animate-spin" />Checking system switching…</div>;
  }
  if (availability.isError) {
    return <div role="alert" className="space-y-4"><p>Unable to check system switching.</p><Button variant="outline" onClick={() => void availability.refetch()}>Try again</Button></div>;
  }
  if (!availability.data?.enabled) return <p role="status">System switching is not available yet.</p>;
  return <NavigationContent systemId={systemId} />;
}

function NavigationContent({ systemId }: { systemId?: string }) {
  const id = systemId && /^[1-9]\d*$/.test(systemId) ? Number(systemId) : NaN;
  const validId = Number.isSafeInteger(id) && id <= 2_147_483_647;
  const catalog = useListNavigationSystems({
    query: { queryKey: getListNavigationSystemsQueryKey(), enabled: !systemId, staleTime: 0, gcTime: 0, retry: false },
    request: { cache: "no-store" },
  });
  const launch = useResolveSystemLaunch(id, {
    query: { queryKey: getResolveSystemLaunchQueryKey(id), enabled: !!systemId && validId, staleTime: 0, gcTime: 0, retry: false },
    request: { cache: "no-store" },
  });
  const launched = useRef<number | null>(null);
  useEffect(() => {
    if (!systemId || !validId || !launch.data || launch.isFetching || launch.isError || launched.current === id) return;
    launched.current = id;
    window.location.replace(launch.data.redirectTo);
  }, [systemId, validId, id, launch.data, launch.isFetching, launch.isError]);

  if (systemId && !validId) return <p role="alert">Choose a valid system.</p>;
  const result = systemId ? launch : catalog;
  if (result.isError) {
    const sessionExpired = result.error.status === 401;
    const returnPath = systemId ? `/switch-system/${systemId}` : "/switch-system";
    return (
      <div role="alert" className="space-y-4 rounded-xl border bg-white p-6">
        <p>{sessionExpired ? "Your LOS session has expired. Sign in to continue." : result.error.message}</p>
        {sessionExpired ? (
          <Button asChild><a href={`/?redirect_url=${encodeURIComponent(returnPath)}`}>Sign in again</a></Button>
        ) : <Button variant="outline" onClick={() => void result.refetch()}>Try again</Button>}
      </div>
    );
  }
  if (result.isPending || result.isFetching || systemId) {
    return <div role="status" className="flex items-center gap-2 text-sm text-gray-600"><Loader2 className="h-4 w-4 animate-spin" />{systemId ? "Opening your system…" : "Loading systems…"}</div>;
  }
  if (!catalog.data?.length) return <p className="text-sm text-gray-600">No systems are available to you. Contact your administrator to request access.</p>;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {catalog.data.map(system => (
        <Button key={system.id} asChild variant="outline" className="h-auto justify-between gap-3 rounded-xl bg-white p-5 text-left">
          <Link href={`/switch-system/${system.id}`}><span className="whitespace-normal">{system.name}</span><ArrowRight className="h-4 w-4 shrink-0" /></Link>
        </Button>
      ))}
    </div>
  );
}

// Connected modules can link here even when their userinfo token has expired.
// Browser Clerk authentication and current Portal grants remain mandatory.
export default function SwitchSystem({ systemId }: { systemId?: string }) {
  return (
    <AccountLayout title="Switch System" description="Choose an available system to continue." eyebrow="LOS Portal">
      {() => <SwitchSystemGate systemId={systemId} />}
    </AccountLayout>
  );
}
