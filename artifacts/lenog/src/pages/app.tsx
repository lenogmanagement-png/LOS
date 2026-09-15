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
import { initials } from "@/lib/initials";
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

      <main className="max-w-6xl mx-auto px-4 py-8">
        <h1 className="text-xl font-medium text-gray-900 mb-4">Systems</h1>
        {systemsLoading ? (
          <p className="text-sm text-gray-500">Loading...</p>
        ) : ordered.length === 0 ? (
          <p className="text-sm text-gray-500">No systems are connected to Lenog yet.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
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

// Large preview on top, like a project card. Uses the superadmin's screenshot, or a coloured placeholder.
function SystemPreview({ system, pending }: { system: AccountSystem; pending: boolean }) {
  return (
    <div className="relative aspect-[16/10] overflow-hidden border-b border-gray-100 bg-gray-100">
      {system.previewUrl ? (
        <img
          src={system.previewUrl}
          alt={`${system.name} preview`}
          loading="lazy"
          className={`h-full w-full object-cover object-top transition duration-300 group-hover:scale-[1.02] ${system.hasAccess ? "" : "grayscale-[60%] opacity-80"}`}
        />
      ) : (
        <div className={`flex h-full w-full items-center justify-center bg-gradient-to-br ${system.hasAccess
          ? "from-[#0D7259] to-[#084C3B]"
          : "from-gray-400 to-gray-500"}`}
        >
          <span className="text-4xl font-semibold tracking-tight text-white/90">{initials(system.name)}</span>
        </div>
      )}
      {!system.hasAccess && (
        <span className={`absolute left-3 top-3 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium shadow-sm ${pending
          ? "bg-yellow-100 text-yellow-800"
          : "bg-white/95 text-gray-700"}`}
        >
          {pending ? <><Clock className="h-3 w-3" />Request pending</> : <><Lock className="h-3 w-3" />No access</>}
        </span>
      )}
    </div>
  );
}

// Clicking a card expands it: the preview moves to the left and the details, modules and button sit on the right.
// Users with access get a button that opens the system (through its login-start page, which signs in via Lenog);
// others can request access.
function SystemCard({ system, expanded, onToggle, onRequestAccess }: {
  system: AccountSystem;
  expanded: boolean;
  onToggle: () => void;
  onRequestAccess: () => void;
}) {
  const panelId = `system-${system.id}-details`;
  const pending = !system.hasAccess && system.requestStatus === "pending";
  return (
    <div className={`overflow-hidden rounded-xl border bg-white shadow-sm transition ${expanded
      ? "sm:col-span-2 lg:col-span-3 border-[#0D7259] shadow-md md:grid md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"
      : "border-gray-200 hover:-translate-y-0.5 hover:border-[#0D7259]/50 hover:shadow-md"}`}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        aria-controls={panelId}
        className="group block w-full self-start text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0D7259]"
      >
        <SystemPreview system={system} pending={pending} />
        <div className="flex items-start gap-3 p-4">
          <div className={`h-9 w-9 shrink-0 rounded-md flex items-center justify-center ${system.hasAccess
            ? "bg-[#0D7259]/10 text-[#0D7259]"
            : "bg-gray-100 text-gray-400"}`}
          >
            <AppWindow className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium text-gray-900">{system.name}</div>
            <p className="mt-0.5 line-clamp-2 text-sm text-gray-500">
              {system.description || (system.hasAccess ? "Click to see details" : "Request access to use this system")}
            </p>
          </div>
          <ChevronDown className={`mt-1 h-4 w-4 shrink-0 transition-transform group-hover:text-[#0D7259] ${expanded ? "rotate-180 text-[#0D7259]" : "text-gray-400"}`} />
        </div>
      </button>

      {expanded && (
        <div id={panelId} className="flex flex-col gap-5 border-t border-gray-100 p-5 md:border-l md:border-t-0">
          {system.details
            ? <p className="whitespace-pre-line text-sm text-gray-700">{system.details}</p>
            : <p className="text-sm text-gray-500">No further details have been added for this system yet.</p>}

          {system.modules.length > 0 && (
            <div>
              <h3 className="mb-2 flex items-center gap-2 text-sm font-medium text-gray-900">
                <Layers className="h-4 w-4 text-[#0D7259]" />
                Modules
              </h3>
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {system.modules.map((item, index) => (
                  <li key={`${item.name}-${index}`} className="rounded-md border border-gray-200 bg-[#f7f8f9] p-3">
                    <div className="text-sm font-medium text-gray-900">{item.name}</div>
                    {item.description && <p className="mt-1 whitespace-pre-line text-sm text-gray-500">{item.description}</p>}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-auto flex justify-end">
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
