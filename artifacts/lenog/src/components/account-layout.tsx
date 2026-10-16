import { type ReactNode, useEffect } from "react";
import { useAuth, useClerk } from "@clerk/react";
import { useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { useGetProfile, getGetProfileQueryKey, type Profile } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { House } from "lucide-react";
import { motion } from "framer-motion";
import { ease } from "@/lib/motion";
import { TopBar, TopBarIconLink } from "@/components/top-bar";

// Frame for the signed-in account pages. Signed-out visitors sign in first and come back here.
export function AccountLayout({ title, description, children, eyebrow = "Your account", wide = false }: {
  title: string;
  description: string;
  children: (profile: Profile) => ReactNode;
  eyebrow?: string;
  wide?: boolean;
}) {
  const { isLoaded, isSignedIn } = useAuth();
  const { signOut } = useClerk();
  const [location, setLocation] = useLocation();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (isLoaded && !isSignedIn) setLocation(`/?redirect_url=${encodeURIComponent(location)}`, { replace: true });
  }, [isLoaded, isSignedIn, location, setLocation]);

  const { data: profile, isError, error } = useGetProfile({
    query: { queryKey: getGetProfileQueryKey(), enabled: !!isSignedIn, retry: false, refetchInterval: 15_000 }
  });

  const handleLogout = async () => {
    queryClient.clear();
    await signOut({ redirectUrl: "/" });
  };

  if (isError) {
    return (
      <div className="min-h-screen bg-dots flex flex-col items-center justify-center p-4">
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
      <div className="min-h-screen bg-dots flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-[#0D7259] border-t-transparent animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-dots">
      <TopBar profile={profile}>
        <TopBarIconLink href="/app" label="Back to home" icon={House} />
      </TopBar>
      <motion.main
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease }}
        className={`mx-auto px-4 py-8 sm:px-6 sm:py-10 ${wide ? "max-w-5xl" : "max-w-3xl"}`}
      >
        <p className="text-sm font-medium text-[#0D7259]">{eyebrow}</p>
        <h1 className="mt-1 text-3xl font-semibold text-gray-900">{title}</h1>
        <p className="mt-1.5 mb-8 text-sm text-gray-500">{description}</p>
        {children(profile)}
      </motion.main>
    </div>
  );
}
