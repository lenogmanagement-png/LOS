import { useEffect, useState } from "react";
import { useAuth, useClerk } from "@clerk/react";
import { useLocation } from "wouter";
import { AppWindow, ArrowRight, ChevronDown, Clock, Layers, Lock } from "lucide-react";
import {
  useGetProfile,
  getGetProfileQueryKey,
  useListAccountSystems,
  getListAccountSystemsQueryKey,
  type AccountSystem,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { TopBar, TopBarLink } from "@/components/top-bar";
import { RequestAccessDialog } from "@/components/request-access-dialog";
import { useQueryClient } from "@tanstack/react-query";

export default function App() {
  const { signOut } = useClerk();
  const { isLoaded, isSignedIn } = useAuth();
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [requestFor, setRequestFor] = useState<AccountSystem | null>(null);

  // Signed-out visitors (e.g. a bookmark or another system's Home button) sign in first instead of seeing Access Denied.
  useEffect(() => {
    if (isLoaded && !isSignedIn) setLocation("/", { replace: true });
  }, [isLoaded, isSignedIn, setLocation]);

  const { data: profile, isLoading: profileLoading, isError, error } = useGetProfile({
    query: {
      queryKey: getGetProfileQueryKey(),
      enabled: !!isSignedIn,
      retry: false, // Don't retry on 403
    }
  });
  const isLoading = !isSignedIn || profileLoading;

  const { data: systems = [], isLoading: systemsLoading } = useListAccountSystems({
    query: { queryKey: getListAccountSystemsQueryKey(), enabled: !!profile }
  });
  // Systems the user can open first; the API already sorts by name, and sort is stable.
  const ordered = [...systems].sort((a, b) => Number(b.hasAccess) - Number(a.hasAccess));

  const handleLogout = async () => {
    queryClient.clear();
    await signOut({ redirectUrl: "/" });
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-dots flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-[#0D7259] border-t-transparent animate-spin" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="min-h-screen bg-dots flex flex-col items-center justify-center p-4">
        <div className="max-w-md w-full bg-white p-8 rounded-lg border shadow-sm text-center space-y-6">
          <div className="text-red-600 font-medium">Access Denied</div>
          <p className="text-sm text-gray-600">
            {(error as any)?.message || "Your account has not been registered in the system. Please contact the administrator."}
          </p>
          <Button
            onClick={handleLogout}
            variant="outline"
            className="border-gray-300 text-gray-700"
          >
            Log out
          </Button>
        </div>
      </div>
    );
  }

  // Everyone sees every system; superadmins also get a portal link
  return (
    <div className="min-h-screen bg-dots">
      <TopBar profile={profile}>
        {profile?.role === "superadmin" && <TopBarLink href="/admin">Superadmin Portal</TopBarLink>}
      </TopBar>

      <main className="max-w-5xl mx-auto px-4 py-8">
        <h1 className="text-xl font-medium text-gray-900 mb-4">Systems</h1>
        {systemsLoading ? (
          <p className="text-sm text-gray-500">Loading...</p>
        ) : ordered.length === 0 ? (
          <p className="text-sm text-gray-500">No systems are connected to Lenog yet.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {ordered.map(system => (
              <SystemCard
                key={system.id}
                system={system}
                expanded={expandedId === system.id}
                onToggle={() => setExpandedId(current => current === system.id ? null : system.id)}
                onRequestAccess={() => setRequestFor(system)}
              />
            ))}
          </div>
        )}
      </main>

      <RequestAccessDialog system={requestFor} onClose={() => setRequestFor(null)} />
    </div>
  );
}

// Clicking a system expands it to show its details and modules. Inside, users with access get a button that
// opens the system (through its login-start page, which signs in via Lenog); others can request access.
function SystemCard({ system, expanded, onToggle, onRequestAccess }: {
  system: AccountSystem;
  expanded: boolean;
  onToggle: () => void;
  onRequestAccess: () => void;
}) {
  const panelId = `system-${system.id}-details`;
  const pending = !system.hasAccess && system.requestStatus === "pending";
  return (
    <div className={`rounded-lg border bg-white shadow-sm transition ${expanded
      ? "sm:col-span-2 lg:col-span-3 border-[#0D7259] shadow"
      : "border-gray-200 hover:border-[#0D7259] hover:shadow"}`}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        aria-controls={panelId}
        className="group w-full rounded-lg p-5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D7259]"
      >
        <div className="flex items-start justify-between gap-3">
          <div className={`h-10 w-10 shrink-0 rounded-md flex items-center justify-center ${system.hasAccess
            ? "bg-[#0D7259]/10 text-[#0D7259]"
            : "bg-gray-100 text-gray-400"}`}
          >
            <AppWindow className="h-5 w-5" />
          </div>
          <div className="flex items-center gap-2">
            {pending ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-yellow-100 px-2 py-0.5 text-xs font-medium text-yellow-800">
                <Clock className="h-3 w-3" />Request pending
              </span>
            ) : !system.hasAccess && (
              <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600">
                <Lock className="h-3 w-3" />No access
              </span>
            )}
            <ChevronDown className={`h-4 w-4 transition-transform group-hover:text-[#0D7259] ${expanded ? "rotate-180 text-[#0D7259]" : "text-gray-400"}`} />
          </div>
        </div>
        <div className="mt-4 font-medium text-gray-900">{system.name}</div>
        {system.description && <p className="mt-1 text-sm text-gray-500">{system.description}</p>}
      </button>

      {expanded && (
        <div id={panelId} className="space-y-5 border-t border-gray-100 px-5 pb-5 pt-4">
          {system.details
            ? <p className="whitespace-pre-line text-sm text-gray-700">{system.details}</p>
            : <p className="text-sm text-gray-500">No further details have been added for this system yet.</p>}

          {system.modules.length > 0 && (
            <div>
              <h3 className="mb-2 flex items-center gap-2 text-sm font-medium text-gray-900">
                <Layers className="h-4 w-4 text-[#0D7259]" />
                Modules
              </h3>
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {system.modules.map((item, index) => (
                  <li key={`${item.name}-${index}`} className="rounded-md border border-gray-200 bg-[#f7f8f9] p-3">
                    <div className="text-sm font-medium text-gray-900">{item.name}</div>
                    {item.description && <p className="mt-1 whitespace-pre-line text-sm text-gray-500">{item.description}</p>}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex justify-end">
            {system.hasAccess && system.launchUrl ? (
              <Button asChild className="bg-[#0D7259] text-white hover:bg-[#0A5C48]">
                <a href={system.launchUrl}>
                  Open {system.name}
                  <ArrowRight className="h-4 w-4" />
                </a>
              </Button>
            ) : pending ? (
              <Button disabled variant="outline">
                <Clock className="h-4 w-4" />
                Request pending
              </Button>
            ) : (
              <Button onClick={onRequestAccess} variant="outline" className="border-[#0D7259] text-[#0D7259] hover:bg-[#0D7259]/10 hover:text-[#0A5C48]">
                <Lock className="h-4 w-4" />
                No access, Request Access
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
