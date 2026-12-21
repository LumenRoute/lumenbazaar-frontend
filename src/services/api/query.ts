import { QueryClient } from "@tanstack/react-query";

import { browserVisibility, type PollVisibility } from "@/services/polling";
import { isTerminalPaymentStatus } from "@/services/payments";

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      mutations: {
        // Connectivity recovery only re-runs the read-only status probe. Unsafe
        // mutations must be retried deliberately by the user, never automatically.
        // `always` also prevents React Query from queueing a mutation while
        // offline and resuming it on reconnect.
        networkMode: "always",
        retry: false
      },
      queries: {
        refetchIntervalInBackground: false,
        refetchOnWindowFocus: false,
        retry: (failureCount, error) => {
          if (error && typeof error === "object" && "retryDeadline" in error) {
            const deadline = Number((error as { retryDeadline?: number }).retryDeadline);
            if (Number.isFinite(deadline) && Date.now() < deadline) {
              return false;
            }
          }
          return failureCount < 1;
        },
        retryDelay: (failureCount, error) => {
          if (error && typeof error === "object" && "retryAfterMs" in error) {
            const ms = Number((error as { retryAfterMs?: number }).retryAfterMs);
            if (Number.isFinite(ms) && ms > 0) {
              return ms;
            }
          }
          return 1000 * Math.pow(2, failureCount);
        },
        staleTime: 30_000
      }
    }
  });
}

export type PollingQueryKind = "background" | "payment";

const BACKGROUND_QUERY_ROOTS = new Set([
  "comparison",
  "conformance",
  "dashboard",
  "health",
  "networkStatus",
  "networks",
  "operators",
  "resources",
  "search",
  "sellers",
  "settlement-trends",
  "supported"
]);

const PAYMENT_QUERY_ROOTS = new Set(["receipt", "receipts", "sellerPayments", "transactions"]);

/** Classifies a query key for hidden-tab polling decisions. */
export function classifyPollingQueryKey(key: readonly unknown[]): PollingQueryKind | null {
  const root = typeof key[0] === "string" ? key[0] : "";
  if (BACKGROUND_QUERY_ROOTS.has(root)) return "background";
  if (PAYMENT_QUERY_ROOTS.has(root)) return "payment";
  return null;
}

type PollableQueryLike = {
  queryKey: readonly unknown[];
  state: { data: unknown };
};

function isTerminalPaymentData(data: unknown): boolean {
  if (data === null || typeof data !== "object") return false;
  if (Array.isArray(data))
    return data.length > 0 && data.every((item) => isTerminalPaymentData(item));
  const record = data as Record<string, unknown>;
  if (typeof record.status === "string" && isTerminalPaymentStatus(record.status)) return true;
  if (Array.isArray(record.items) && record.items.length > 0) {
    return record.items.every((item) => isTerminalPaymentData(item));
  }
  return false;
}

export function isResumablePollingQuery(query: PollableQueryLike): boolean {
  const kind = classifyPollingQueryKey(query.queryKey);
  if (kind === null) return false;
  if (kind === "payment" && isTerminalPaymentData(query.state.data)) return false;
  return true;
}

export const RESUME_JITTER_BASE_MS = 250;
export const RESUME_JITTER_MAX_MS = 1_000;

/** Resumption delay with bounded jitter to avoid request bursts after resume. */
export function resumeDelayWithJitter(
  random: () => number = Math.random,
  baseMs: number = RESUME_JITTER_BASE_MS,
  maxMs: number = RESUME_JITTER_MAX_MS
) {
  const value = Math.min(Math.max(random(), 0), 1);
  return Math.round(baseMs + value * (maxMs - baseMs));
}

type VisibilityPollingOptions = {
  visibility?: PollVisibility | undefined;
  random?: () => number;
  setTimer?: (callback: () => void, delayMs: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (timer: ReturnType<typeof setTimeout>) => void;
};

export type VisibilityPollingHandle = {
  dispose: () => void;
};

/**
 * Pauses approved background polling while the tab is hidden. When the tab
 * becomes visible again, one jittered timer refreshes only stale, non-terminal
 * pollable queries. Visibility changes never create duplicate timers, and
 * disposing the handle (route unmount) clears the timer and listener.
 */
export function installVisibilityPolling(
  queryClient: QueryClient,
  options: VisibilityPollingOptions = {}
): VisibilityPollingHandle {
  const visibility = options.visibility ?? browserVisibility();
  if (visibility === undefined) {
    return { dispose: () => undefined };
  }

  const random = options.random ?? Math.random;
  const setTimer = options.setTimer ?? ((callback, delayMs) => setTimeout(callback, delayMs));
  const clearTimer = options.clearTimer ?? ((timer) => clearTimeout(timer));
  let hidden = visibility.isHidden();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;

  const clearResumeTimer = () => {
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
  };

  const cancelBackgroundQueries = () => {
    void queryClient.cancelQueries({
      predicate: (query) => classifyPollingQueryKey(query.queryKey) === "background"
    });
  };

  const scheduleResume = () => {
    if (disposed || hidden || timer !== null) return;
    timer = setTimer(() => {
      timer = null;
      if (disposed || hidden) return;
      void queryClient.refetchQueries({
        predicate: (query) => isResumablePollingQuery(query),
        stale: true
      });
    }, resumeDelayWithJitter(random));
  };

  const handleVisibilityChange = () => {
    if (disposed) return;
    const nextHidden = visibility.isHidden();
    if (nextHidden) {
      hidden = true;
      clearResumeTimer();
      cancelBackgroundQueries();
      return;
    }
    if (!hidden) return;
    hidden = false;
    scheduleResume();
  };

  const unsubscribe = visibility.subscribe(handleVisibilityChange);
  if (hidden) {
    cancelBackgroundQueries();
  }

  return {
    dispose: () => {
      if (disposed) return;
      disposed = true;
      clearResumeTimer();
      unsubscribe();
    }
  };
}

export function getQueryObserverLeakCount(queryClient: QueryClient): number {
  const cache = queryClient.getQueryCache();
  let totalListeners = 0;
  for (const query of cache.getAll()) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if (typeof (query as any).getObserversCount === "function") {
      totalListeners += query.getObserversCount();
    }
  }
  return totalListeners;
}

export const queryKeys = {
  comparison: (resourceIds: string[]) => ["comparison", resourceIds] as const,
  conformance: ["conformance"] as const,
  dashboard: ["dashboard"] as const,
  settlementTrends: ["settlement-trends"] as const,
  health: ["health"] as const,
  networks: (networkId: string) => ["networks", networkId] as const,
  networkStatus: ["network-status"] as const,
  operators: ["operators"] as const,
  resources: (filters: Record<string, unknown>, networkId?: string) =>
    ["resources", networkId, filters] as const,
  search: (filters: Record<string, unknown>, networkId?: string) =>
    ["search", networkId, filters] as const,
  sellers: ["sellers"] as const,
  supported: ["supported"] as const,
  // Cursor-paginated queries
  transactions: (
    filters: Record<string, unknown>,
    networkId: string,
    cursor?: string,
    direction?: "forward" | "backward"
  ) => ["transactions", networkId, filters, cursor, direction] as const,
  sellerPayments: (
    sellerId: string,
    networkId: string,
    cursor?: string,
    direction?: "forward" | "backward"
  ) => ["sellerPayments", networkId, sellerId, cursor, direction] as const
};
