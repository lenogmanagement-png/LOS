import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSendPresenceHeartbeat, getListPresenceQueryKey } from "@workspace/api-client-react";

// Tells Lenog this person has the portal open: now, every 30 seconds while the tab is visible, and on returning to it.
export function usePresenceHeartbeat(enabled: boolean) {
  const queryClient = useQueryClient();
  const firstBeatDone = useRef(false);
  const { mutate } = useSendPresenceHeartbeat({
    mutation: {
      // Refresh the online panel once the first heartbeat lands, so people see themselves straight away.
      onSuccess: () => {
        if (firstBeatDone.current) return;
        firstBeatDone.current = true;
        queryClient.invalidateQueries({ queryKey: getListPresenceQueryKey() });
      },
    },
  });

  useEffect(() => {
    if (!enabled) return;
    const beat = () => {
      if (document.visibilityState === "visible") mutate();
    };
    beat();
    const timer = window.setInterval(beat, 30_000);
    document.addEventListener("visibilitychange", beat);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", beat);
    };
  }, [enabled, mutate]);
}
