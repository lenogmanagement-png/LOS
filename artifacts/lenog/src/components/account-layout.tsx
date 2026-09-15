import { type ReactNode, useEffect } from "react";
import { useAuth, useClerk } from "@clerk/react";
import { Link, useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { useGetProfile, getGetProfileQueryKey, type Profile } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { AccountMenu } from "@/components/account-menu";

// Frame for the signed-in account pages. Signed-out visitors sign in first and come back here.
export function AccountLayout({ title, description, children }: {
  title: string;
  description: string;
  children: (profile: Profile) => ReactNode;
}) {
  const { isLoaded, isSignedIn } = useAuth();
  const { signOut } = useClerk();
  const [location, setLocation] = useLocation();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (isLoaded && !isSignedIn) setLocation(`/?redirect_url=${encodeURIComponent(location)}`, { replace: true });
  }, [isLoaded, isSignedIn, location, setLocation]);

  const { data: profile, isError, error } = useGetProfile({
    query: { queryKey: getGetProfileQueryKey(), enabled: !!isSignedIn, retry: false }
  });

  const handleLogout = async () => {
    queryClient.clear();
    await signOut({ redirectUrl: "/" });
  };

  if (isError) {
    return (
      <div className="min-h-screen bg-[#f7f8f9] flex flex-col items-center justify-center p-4">
        <div className="max-w-md w-full bg-white p-8 rounded-lg border shadow-sm text-center space-y-6">
          <div className="text-red-600 font-medium">Access Denied</div>
          <p className="text-sm text-gray-600">
            {(error as any)?.message || "Your account has not been registered in the system. Please contact the administrator."}
          </p>
          <Button onClick={handleLogout} variant="outline" className="border-gray-300 text-gray-700">Log out</Button>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="min-h-screen bg-[#f7f8f9] flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-[#116952] border-t-transparent animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f7f8f9]">
      <div className="flex flex-wrap justify-end gap-2 p-4">
        <Button asChild variant="outline" className="bg-white border-gray-300 text-gray-700 shadow-sm">
          <Link href="/app">Back to home</Link>
        </Button>
        <AccountMenu profile={profile} />
        <Button onClick={handleLogout} variant="outline" className="bg-white border-gray-300 text-gray-700 shadow-sm">
          Log out
        </Button>
      </div>
      <main className="max-w-3xl mx-auto px-4 pb-12">
        <h1 className="text-xl font-medium text-gray-900">{title}</h1>
        <p className="mt-1 mb-6 text-sm text-gray-500">{description}</p>
        {children(profile)}
      </main>
    </div>
  );
}
