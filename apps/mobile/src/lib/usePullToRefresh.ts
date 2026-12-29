import { useCallback, useState } from 'react';

/**
 * `refreshing` and `onRefresh` for a RefreshControl. The spinner shows only
 * for a pull: tied to the query's own state it would also drop down by itself
 * whenever the app refetches in the background.
 */
export function usePullToRefresh(...refetch: (() => Promise<unknown>)[]): { refreshing: boolean; onRefresh: () => void } {
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void Promise.allSettled(refetch.map((f) => f())).finally(() => setRefreshing(false));
  }, refetch);
  return { refreshing, onRefresh };
}
