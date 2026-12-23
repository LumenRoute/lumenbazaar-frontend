import { describe, expect, it, vi } from "vitest";

import {
  classifyPollingQueryKey,
  createQueryClient,
  installVisibilityPolling,
  isResumablePollingQuery,
  resumeDelayWithJitter,
  type VisibilityPollingHandle
} from "./query";
import type { PollVisibility } from "@/services/polling";

function createFakeVisibility(initialHidden = false) {
  let hidden = initialHidden;
  const listeners = new Set<() => void>();

  const visibility: PollVisibility = {
    isHidden: () => hidden,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  };

  return {
    listenerCount: () => listeners.size,
    setHidden: (next: boolean) => {
      hidden = next;
      for (const listener of listeners) listener();
    },
    visibility
  };
}

function createFakeScheduler() {
  const timers = new Map<number, () => void>();
  let nextId = 1;

  return {
    clearTimer: (timer: ReturnType<typeof setTimeout>) => {
      timers.delete(Number(timer));
    },
    pendingCount: () => timers.size,
    runAll: () => {
      const callbacks = [...timers.values()];
      timers.clear();
      for (const callback of callbacks) callback();
    },
    setTimer: (callback: () => void) => {
      const id = nextId++;
      timers.set(id, callback);
      return id as unknown as ReturnType<typeof setTimeout>;
    }
  };
}

describe("visibility-aware background polling", () => {
  it("classifies background and payment query keys", () => {
    expect(classifyPollingQueryKey(["operators"])).toBe("background");
    expect(classifyPollingQueryKey(["networkStatus"])).toBe("background");
    expect(classifyPollingQueryKey(["sellerPayments", "stellar:testnet"])).toBe("payment");
    expect(classifyPollingQueryKey(["receipt", "receipt_1"])).toBe("payment");
    expect(classifyPollingQueryKey(["unknown"])).toBeNull();
  });

  it("skips terminal payment states and unrelated queries on resume", () => {
    const pendingPayment = {
      queryKey: ["sellerPayments", "stellar:testnet"],
      state: { data: { status: "pending" } }
    };
    const settledPayment = {
      queryKey: ["sellerPayments", "stellar:testnet"],
      state: { data: { status: "settled" } }
    };
    const background = { queryKey: ["operators"], state: { data: null } };
    const unrelated = { queryKey: ["comparison"], state: { data: null } };

    expect(isResumablePollingQuery(pendingPayment)).toBe(true);
    expect(isResumablePollingQuery(settledPayment)).toBe(false);
    expect(classifyPollingQueryKey(unrelated.queryKey)).toBe("background");
    expect(isResumablePollingQuery(background)).toBe(true);
    expect(isResumablePollingQuery({ queryKey: ["bookmarks"], state: { data: null } })).toBe(false);
  });

  it("pauses on hide, resumes once with jitter, and clears on unmount", () => {
    const queryClient = createQueryClient();
    const cancelSpy = vi.spyOn(queryClient, "cancelQueries").mockResolvedValue();
    const refetchSpy = vi.spyOn(queryClient, "refetchQueries").mockResolvedValue();
    const fake = createFakeVisibility(false);
    const scheduler = createFakeScheduler();

    const handle: VisibilityPollingHandle = installVisibilityPolling(queryClient, {
      clearTimer: scheduler.clearTimer,
      random: () => 0.5,
      setTimer: scheduler.setTimer,
      visibility: fake.visibility
    });

    expect(resumeDelayWithJitter(() => 0.5)).toBe(625);
    expect(scheduler.pendingCount()).toBe(0);

    fake.setHidden(true);
    expect(cancelSpy).toHaveBeenCalledTimes(1);
    expect(scheduler.pendingCount()).toBe(0);

    fake.setHidden(false);
    expect(scheduler.pendingCount()).toBe(1);
    // Duplicate visibility notifications do not create duplicate timers.
    fake.setHidden(false);
    expect(scheduler.pendingCount()).toBe(1);

    scheduler.runAll();
    expect(refetchSpy).toHaveBeenCalledTimes(1);
    expect(refetchSpy).toHaveBeenCalledWith(expect.objectContaining({ stale: true }));

    // Hide again before resume timer fires clears the timer.
    fake.setHidden(true);
    fake.setHidden(false);
    expect(scheduler.pendingCount()).toBe(1);
    handle.dispose();
    expect(scheduler.pendingCount()).toBe(0);
    expect(fake.listenerCount()).toBe(0);

    fake.setHidden(false);
    expect(scheduler.pendingCount()).toBe(0);
    expect(refetchSpy).toHaveBeenCalledTimes(1);
  });

  it("starts paused when the tab is already hidden", () => {
    const queryClient = createQueryClient();
    const cancelSpy = vi.spyOn(queryClient, "cancelQueries").mockResolvedValue();
    const refetchSpy = vi.spyOn(queryClient, "refetchQueries").mockResolvedValue();
    const fake = createFakeVisibility(true);
    const scheduler = createFakeScheduler();

    const handle = installVisibilityPolling(queryClient, {
      clearTimer: scheduler.clearTimer,
      random: () => 0,
      setTimer: scheduler.setTimer,
      visibility: fake.visibility
    });

    expect(cancelSpy).toHaveBeenCalledTimes(1);
    expect(scheduler.pendingCount()).toBe(0);

    fake.setHidden(false);
    expect(scheduler.pendingCount()).toBe(1);
    scheduler.runAll();
    expect(refetchSpy).toHaveBeenCalledTimes(1);
    handle.dispose();
  });
});
