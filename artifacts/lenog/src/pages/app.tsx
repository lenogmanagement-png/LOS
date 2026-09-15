import { useEffect } from "react";
import { useAuth, useClerk } from "@clerk/react";
import { useLocation } from "wouter";
import { AppWindow, ArrowRight } from "lucide-react";
import {
  useGetProfile,
  getGetProfileQueryKey,
  useListMySystems,
  getListMySystemsQueryKey,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { TopBar, TopBarLink } from "@/components/top-bar";
import { useQueryClient } from "@tanstack/react-query";

export default function App() {
  const { signOut } = useClerk();
  const { isLoaded, isSignedIn } = useAuth();
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();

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

  const { data: systems = [], isLoading: systemsLoading } = useListMySystems({
    query: { queryKey: getListMySystemsQueryKey(), enabled: !!profile }
  });

  const handleLogout = async () => {
    queryClient.clear();
    await signOut({ redirectUrl: "/" });
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#f7f8f9] flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-[#0D7259] border-t-transparent animate-spin" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="min-h-screen bg-[#f7f8f9] flex flex-col items-center justify-center p-4">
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

  // Users see the systems they have been granted; superadmins also get a portal link
  return (
    <div className="min-h-screen bg-[#f7f8f9]">
      <TopBar profile={profile}>
        {profile?.role === "superadmin" && <TopBarLink href="/admin">Superadmin Portal</TopBarLink>}
      </TopBar>

      <main className="max-w-5xl mx-auto px-4 py-8">
        <h1 className="text-xl font-medium text-gray-900 mb-4">Your systems</h1>
        {systemsLoading ? (
          <p className="text-sm text-gray-500">Loading...</p>
        ) : systems.length === 0 ? (
          <p className="text-sm text-gray-500">No systems have been assigned to you yet.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {/* Each tile opens the system's login-start page, which signs in through Lenog. */}
            {systems.map(system => (
              <a
                key={system.id}
                href={system.launchUrl}
                className="group block text-left bg-white border border-gray-200 rounded-lg p-5 shadow-sm transition hover:border-[#0D7259] hover:shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D7259]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="h-10 w-10 rounded-md bg-[#0D7259]/10 text-[#0D7259] flex items-center justify-center">
                    <AppWindow className="h-5 w-5" />
                  </div>
                  <ArrowRight className="h-4 w-4 text-gray-400 transition-colors group-hover:text-[#0D7259]" />
                </div>
                <div className="mt-4 font-medium text-gray-900">{system.name}</div>
                {system.description && <p className="mt-1 text-sm text-gray-500">{system.description}</p>}
              </a>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
