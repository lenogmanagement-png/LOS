import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { navigateTo } from "@/lib/navigate";
import { isTutorialActive } from "@/tutorial/mode";

export function usePortalLaunch() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [launchingKey, setLaunchingKey] = useState<string | null>(null);
  // A ref closes the gap before React disables the launch buttons.
  const launchingRef = useRef(false);

  useEffect(() => {
    const reset = (event: PageTransitionEvent) => {
      if (event.persisted) {
        launchingRef.current = false;
        setLaunchingKey(null);
      }
    };
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  const launch = async (key: string, label: string, resolve: () => Promise<{ redirectTo: string }>, queryKey: readonly unknown[], allowHttp = false) => {
    if (launchingRef.current) return;
    launchingRef.current = true;
    setLaunchingKey(key);
    try {
      const { redirectTo } = await resolve();
      const validAddress = allowHttp ? /^https?:\/\//i : /^https:\/\//i;
      if (!validAddress.test(redirectTo)) throw new Error("The destination address is unavailable. Contact your administrator.");
      navigateTo(redirectTo);
      // A lesson stays on this page, so the button must not stay on "Opening…".
      if (isTutorialActive()) {
        launchingRef.current = false;
        setLaunchingKey(null);
      }
    } catch (error) {
      launchingRef.current = false;
      setLaunchingKey(null);
      toast({ title: `Couldn't open ${label}`, description: error instanceof Error ? error.message : "Please try again.", variant: "destructive" });
      void queryClient.invalidateQueries({ queryKey });
    }
  };

  return { launch, launchingKey };
}
