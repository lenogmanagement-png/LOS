import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getHomepagePreferences, setHomepageSystemsView, setHomepageTab, setSystemPin,
  getListAccountSystemsQueryKey, type HomepagePreferences,
} from "@workspace/api-client-react";

type Change = { tab: HomepagePreferences["tab"] } |
  { systemsView: HomepagePreferences["systemsView"] } | { systemId: number; pinned: boolean };

export function useHomepagePreferences(userId: string | undefined, enabled: boolean) {
  const client = useQueryClient();
  // Scope the cache to the authenticated identity, including account changes without a reload.
  const queryKey = ["homepage-preferences", userId];
  const mutationKey = [...queryKey, "save"];
  // A save can still be in flight when the user switches between portal pages.
  const busy = useIsMutating({ mutationKey, exact: true }) > 0;
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => getHomepagePreferences({ signal, cache: "no-store" }),
    enabled: enabled && !!userId,
    retry: false,
    gcTime: 0,
    refetchInterval: 15_000,
  });
  const mutation = useMutation({
    mutationKey,
    mutationFn: (change: Change) => {
      if ("tab" in change) return setHomepageTab(change);
      if ("systemsView" in change) return setHomepageSystemsView(change);
      return setSystemPin(change.systemId, { pinned: change.pinned });
    },
    onMutate: async (change) => {
      await client.cancelQueries({ queryKey });
      const previous = client.getQueryData<HomepagePreferences>(queryKey);
      if (previous) client.setQueryData<HomepagePreferences>(queryKey, "tab" in change || "systemsView" in change
        ? { ...previous, ...change }
        : { ...previous, pinnedSystemIds: change.pinned
          ? [...new Set([...previous.pinnedSystemIds, change.systemId])]
          : previous.pinnedSystemIds.filter(id => id !== change.systemId) });
      return { previous, queryKey, userId };
    },
    onError: (_error, _change, context) => {
      // A save may finish after an account switch. Restore only its original account's cache.
      if (context?.previous) client.setQueryData(context.queryKey, context.previous);
      if (context?.userId === userId) void client.invalidateQueries({ queryKey: getListAccountSystemsQueryKey() });
    },
    onSettled: (_data, _error, _change, context) => context
      ? client.invalidateQueries({ queryKey: context.queryKey })
      : undefined,
  });
  return {
    ...query,
    tab: query.isError ? "all" : query.data?.tab ?? "all",
    systemsView: query.isError ? "detailed" : query.data?.systemsView ?? "detailed",
    pinnedIds: new Set(query.isError ? [] : query.data?.pinnedSystemIds ?? []),
    busy,
    saveError: mutation.isError,
    saved: mutation.isSuccess,
    change: (change: Change) => {
      if (query.isSuccess && !client.isMutating({ mutationKey, exact: true })) mutation.mutate(change);
    },
  };
}
