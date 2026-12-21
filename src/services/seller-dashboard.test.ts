import { describe, expect, it } from "vitest";

import type { PaymentActivity } from "./payments";
import {
  createOptimisticSellerMutations,
  loadSellerDashboard,
  summarizeSellerEarnings
} from "./seller-dashboard";

describe("seller dashboard", () => {
  it("summarizes seller identity, resources, and recent payments", () => {
    const dashboard = loadSellerDashboard("seller_atlas_weather", "demo");

    expect(dashboard.identityStatus).toBe("connected");
    expect(dashboard.verificationStatus).toBe("verified");
    expect(dashboard.resourceCount).toBe(1);
    expect(dashboard.recentPayments).toHaveLength(1);
  });

  it("rejects fixture seller data outside demo mode", () => {
    expect(() => loadSellerDashboard("seller_atlas_weather", "testnet")).toThrow(
      "Bundled fixtures"
    );
  });
});

function activity(
  overrides: Partial<PaymentActivity["attempt"]> = {},
  settlementStatus?: "settled" | "failed" | "pending"
): PaymentActivity {
  const attempt = {
    amount: "1.0000000",
    assetCode: "USDC",
    assetIssuer: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
    createdAt: "2026-09-02T16:00:00.000Z",
    network: "stellar:testnet" as const,
    sellerId: "seller_atlas_weather",
    status: "settled" as const,
    ...overrides
  };

  return {
    attempt,
    ...(settlementStatus === undefined
      ? {}
      : {
          settlement: {
            id: `settlement_${attempt.amount}`,
            network: attempt.network,
            paymentAttemptId: "attempt",
            status: settlementStatus
          } as PaymentActivity["settlement"]
        })
  } as PaymentActivity;
}

describe("seller earnings summary", () => {
  it("never combines the same symbol from different issuers", () => {
    const summary = summarizeSellerEarnings([
      activity({ amount: "1.5" }),
      activity({
        amount: "2.25",
        assetIssuer: "GBZXN7PIRZGNMHGAIQW7QEJWW36L5CVVNRYANMDW2G3QOF2VCR4DQSQE"
      })
    ]);

    expect(summary.groups).toHaveLength(2);
    expect(summary.groups.map((group) => group.settledTotal)).toEqual(["1.5", "2.25"]);
  });

  it("separates networks and reports the covered time range", () => {
    const summary = summarizeSellerEarnings([
      activity({ createdAt: "2026-09-01T00:00:00.000Z" }),
      activity({ createdAt: "2026-09-03T00:00:00.000Z", network: "stellar:pubnet" })
    ]);

    expect(summary.groups).toHaveLength(2);
    expect(summary.from).toBe("2026-09-01T00:00:00.000Z");
    expect(summary.to).toBe("2026-09-03T00:00:00.000Z");
  });

  it("keeps zero and very large settled totals exact", () => {
    const summary = summarizeSellerEarnings([
      activity({ amount: "0.0000000" }),
      activity({ amount: "9007199254740992.0000001" })
    ]);

    expect(summary.groups[0]?.settledTotal).toBe("9007199254740992.0000001");
  });

  it("counts pending and failed attempts without adding them to settled totals", () => {
    const summary = summarizeSellerEarnings([
      activity({ amount: "1" }),
      activity({ amount: "5", status: "verified" }, "pending"),
      activity({ amount: "7", status: "failed" }, "failed")
    ]);

    expect(summary.groups).toHaveLength(1);
    expect(summary.groups[0]).toMatchObject({
      failedCount: 1,
      pendingCount: 1,
      settledCount: 1,
      settledTotal: "1"
    });
  });

  it("marks an unparseable amount unavailable instead of dropping it", () => {
    const summary = summarizeSellerEarnings([activity({ amount: "not-a-number" })]);

    expect(summary.groups[0]).toMatchObject({ amountUnavailable: true, settledTotal: null });
    expect(summary.unavailable).toBe(true);
  });

  it("returns an empty, available summary without activity", () => {
    expect(summarizeSellerEarnings([])).toEqual({
      from: null,
      groups: [],
      to: null,
      unavailable: false
    });
  });
});

describe("optimistic seller mutation rollback", () => {
  type State = { status: string; title: string };
  const initial: State = { status: "draft", title: "Old" };

  it("rolls back deterministic validation rejection", async () => {
    const store = createOptimisticSellerMutations(initial);
    const result = await store.run({
      actionId: "publish",
      optimisticState: { status: "published", title: "Old" },
      mutate: async () => {
        throw Object.assign(new Error("Invalid resource"), { code: "VALIDATION", status: 422 });
      },
      refetch: async () => ({ status: "refetched", title: "Old" })
    });

    expect(result.status).toBe("rolled_back");
    expect(store.getState()).toEqual(initial);
    expect(result.error).toMatchObject({ actionId: "publish", code: "VALIDATION" });
  });

  it("refetches on network failure", async () => {
    const store = createOptimisticSellerMutations(initial);
    const result = await store.run({
      actionId: "disable",
      optimisticState: { status: "disabled", title: "Old" },
      mutate: async () => {
        throw new Error("Network down");
      },
      refetch: async () => ({ status: "draft", title: "Server" })
    });

    expect(result.status).toBe("refetched");
    expect(store.getState()).toEqual({ status: "draft", title: "Server" });
    expect(result.error?.actionId).toBe("disable");
  });

  it("refetches stale version conflicts", async () => {
    const store = createOptimisticSellerMutations(initial);
    const result = await store.run({
      actionId: "edit",
      optimisticState: { status: "draft", title: "New" },
      mutate: async () => {
        throw Object.assign(new Error("Version conflict"), { status: 409 });
      },
      refetch: async () => ({ status: "draft", title: "Latest server title" })
    });

    expect(result.status).toBe("refetched");
    expect(store.getState().title).toBe("Latest server title");
  });

  it("does not restore an older unrelated state after a concurrent mutation", async () => {
    const store = createOptimisticSellerMutations(initial);
    let rejectFirst: (error: unknown) => void = () => undefined;
    const first = store.run({
      actionId: "edit",
      optimisticState: { status: "draft", title: "First" },
      mutate: () =>
        new Promise((_, reject) => {
          rejectFirst = reject;
        }),
      refetch: async () => ({ status: "disabled", title: "Server authoritative" })
    });

    const second = await store.run({
      actionId: "publish",
      optimisticState: { status: "published", title: "Second" },
      mutate: async () => ({ status: "published", title: "Second" }),
      refetch: async () => ({ status: "published", title: "Server authoritative" })
    });
    expect(second.status).toBe("success");

    rejectFirst(Object.assign(new Error("Validation rejected"), { status: 422 }));
    const firstResult = await first;

    expect(firstResult.status).toBe("refetched");
    expect(store.getState()).toEqual({ status: "disabled", title: "Server authoritative" });
    expect(firstResult.error?.actionId).toBe("edit");
  });
});
