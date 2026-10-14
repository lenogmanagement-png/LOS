import { getGetSwitchSystemStatusQueryKey, useGetSwitchSystemStatus } from "@workspace/api-client-react";

// Runtime server decision; no public Vite flag or client role can enable access.
export function useSwitchSystemAvailability() {
  return useGetSwitchSystemStatus({
    query: { queryKey: getGetSwitchSystemStatusQueryKey(), staleTime: 0, gcTime: 0, retry: false },
    request: { cache: "no-store" },
  });
}
