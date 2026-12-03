import { DependencyList, useCallback, useEffect, useRef, useState } from 'react';

interface UseApiOptions {
  /** Re-fetch in the background every N ms (keeps showing the previous data meanwhile). */
  pollMs?: number;
  /** Skip fetching until this is true. */
  enabled?: boolean;
}

export interface UseApiResult<T> {
  data: T | undefined;
  error: unknown;
  loading: boolean;        // first load (no data yet)
  refreshing: boolean;     // background reload with data on screen
  reload: () => void;
}

/**
 * Fetches data when `deps` change, cancels outdated requests, supports polling.
 * Keeps the last good data visible during reloads and errors.
 */
export function useApi<T>(fetcher: (signal: AbortSignal) => Promise<T>, deps: DependencyList, options: UseApiOptions = {}): UseApiResult<T> {
  const { pollMs, enabled = true } = options;
  const [data, setData] = useState<T>();
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(enabled);
  const [refreshing, setRefreshing] = useState(false);
  const [tick, setTick] = useState(0);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const hasData = useRef(false);

  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    hasData.current = false;
    setData(undefined);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    if (hasData.current) setRefreshing(true);
    else setLoading(true);

    fetcherRef.current(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        hasData.current = true;
        setData(result);
        setError(null);
      })
      .catch((err) => {
        if (controller.signal.aborted || (err as Error)?.name === 'AbortError') return;
        setError(err);
      })
      .finally(() => {
        if (controller.signal.aborted) return;
        setLoading(false);
        setRefreshing(false);
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick, enabled]);

  useEffect(() => {
    if (!pollMs || !enabled) return;
    const id = window.setInterval(reload, pollMs);
    return () => window.clearInterval(id);
  }, [pollMs, enabled, reload]);

  return { data, error, loading, refreshing, reload };
}
