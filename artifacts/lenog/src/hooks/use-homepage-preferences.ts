import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getHomepagePreferences, setHomepageTab, setSystemPin,
  getListAccountSystemsQueryKey, type HomepagePreferences,
} from "@workspace/api-client-react";

type Change = { tab: HomepagePreferences["tab"] } | { systemId: number; pinned: boolean };

export function useHomepagePreferences(userId: string | undefined, enabled: boolean) {
  const client = useQueryClient();
  // Scope the cache to the authenticated identity, including account changes without a reload.
  const queryKey = ["homepage-preferences", userId];
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => getHomepagePreferences({ signal, cache: "no-store" }),
    enabled: enabled && !!userId,
    retry: false,
    gcTime: 0,
    refetchInterval: 15_000,
  });
  const mutation = useMutation({
    mutationFn: (change: Change) => "tab" in change
      ? setHomepageTab({ tab: change.tab })
      : setSystemPin(change.systemId, { pinned: change.pinned }),
    onMutate: async (change) => {
      await client.cancelQueries({ queryKey });
      const previous = client.getQueryData<HomepagePreferences>(queryKey);
      if (previous) client.setQueryData<HomepagePreferences>(queryKey, "tab" in change
        ? { ...previous, tab: change.tab }
        : { ...previous, pinnedSystemIds: change.pinned
          ? [...new Set([...previous.pinnedSystemIds, change.systemId])]
          : previous.pinnedSystemIds.filter(id => id !== change.systemId) });
      return { previous };
    },
    onError: (_error, _change, context) => {
      if (context?.previous) client.setQueryData(queryKey, context.previous);
      void client.invalidateQueries({ queryKey: getListAccountSystemsQueryKey() });
    },
    onSettled: () => client.invalidateQueries({ queryKey }),
  });
  return {
    ...query,
    tab: query.isError ? "all" : query.data?.tab ?? "all",
    pinnedIds: new Set(query.isError ? [] : query.data?.pinnedSystemIds ?? []),
    busy: mutation.isPending,
    saveError: mutation.isError,
    saved: mutation.isSuccess,
    change: (change: Change) => { if (query.isSuccess && !mutation.isPending) mutation.mutate(change); },
  };
}
