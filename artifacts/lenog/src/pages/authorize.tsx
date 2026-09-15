import { useEffect, useRef, useState } from "react";
import { useAuth } from "@clerk/react";
import { Link, useLocation } from "wouter";
import { useApproveAuthorization } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";

// Finishes an OpenID Connect sign-in that another system started. Signed-in users go straight
// back to that system with no consent screen; everyone else signs in first and returns here.
export default function Authorize() {
  const { isLoaded, isSignedIn } = useAuth();
  const [, setLocation] = useLocation();
  const approve = useApproveAuthorization();
  const [error, setError] = useState("");
  const started = useRef(false);

  useEffect(() => {
    if (!isLoaded || started.current) return;
    const search = window.location.search;
    const params = Object.fromEntries(new URLSearchParams(search));
    const toLogin = () => setLocation(`/?redirect_url=${encodeURIComponent(`/authorize${search}`)}`, { replace: true });
    // prompt=none must answer without showing a login form, so the API returns login_required instead.
    if (!isSignedIn && !params.prompt?.split(" ").includes("none")) { toLogin(); return; }
    started.current = true;
    approve.mutate({ data: params }, {
      onSuccess: result => {
        if (result.redirectTo) window.location.replace(result.redirectTo);
        else if (result.loginRequired && !isSignedIn) toLogin();
        else setError("Lenog could not confirm your sign-in. Refresh the page and try again.");
      },
      onError: (err: any) => setError(err.message || "This sign-in request could not be completed."),
    });
  }, [isLoaded, isSignedIn, approve, setLocation]);

  return (
    <div className="min-h-screen bg-[#f7f8f9] flex items-center justify-center p-4">
      {error ? (
        <div className="max-w-md w-full bg-white p-8 rounded-lg border shadow-sm text-center space-y-6">
          <div className="text-red-600 font-medium">Unable to sign you in</div>
          <p className="text-sm text-gray-600">{error}</p>
          <Button asChild variant="outline" className="border-gray-300 text-gray-700">
            <Link href="/app">Return to Lenog</Link>
          </Button>
        </div>
      ) : (
        <div role="status" aria-label="Signing you in" className="w-8 h-8 rounded-full border-2 border-[#0D7259] border-t-transparent animate-spin" />
      )}
    </div>
  );
}
