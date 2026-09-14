import { useEffect } from "react";
import { useClerk } from "@clerk/react";
import { useLocation } from "wouter";
import { useGetProfile, getGetProfileQueryKey } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { useQueryClient } from "@tanstack/react-query";

export default function App() {
  const { signOut } = useClerk();
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  
  const { data: profile, isLoading, isError, error } = useGetProfile({
    query: {
      queryKey: getGetProfileQueryKey(),
      retry: false, // Don't retry on 403
    }
  });

  const handleLogout = async () => {
    queryClient.clear();
    await signOut({ redirectUrl: "/" });
  };

  useEffect(() => {
    if (profile?.role === "superadmin") {
      setLocation("/admin");
    }
  }, [profile, setLocation]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#f7f8f9] flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-[#116952] border-t-transparent animate-spin" />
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

  // Ordinary users see ONLY blank page and Log out
  return (
    <div className="min-h-screen bg-[#f7f8f9] relative">
      <div className="absolute top-4 right-4">
        <Button 
          onClick={handleLogout}
          variant="outline"
          className="bg-white border-gray-300 text-gray-700 shadow-sm"
        >
          Log out
        </Button>
      </div>
    </div>
  );
}
