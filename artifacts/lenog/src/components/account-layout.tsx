import { type ReactNode, useEffect } from "react";
import { useAuth, useClerk } from "@clerk/react";
import { useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { useGetProfile, getGetProfileQueryKey, type Profile } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { motion } from "framer-motion";
import { ease } from "@/lib/motion";
import { PortalLayout } from "@/components/portal-layout";

// Frame for the signed-in account pages. Signed-out visitors sign in first and come back here.
export function AccountLayout({ title, description, children, eyebrow = "Your account" }: {
  title?: string;
  description?: string;
  children: (profile: Profile) => ReactNode;
  eyebrow?: string;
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
    <PortalLayout profile={profile}>
      <motion.main
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease }}
        className="w-full min-w-0 p-4 sm:px-6 sm:py-5"
      >
        {title && (
          <div className="mb-5">
            <p className="text-xs font-semibold text-primary">{eyebrow}</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-foreground">{title}</h1>
            {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
          </div>
        )}
        {children(profile)}
      </motion.main>
    </PortalLayout>
  );
}
