import { describe, expect, it } from "vitest";

import { ApiClientError } from "@/services/api/client";

import {
  emptyStateForCollection,
  hasMeaningfulDraftChanges,
  isSensitivePaymentKey,
  loadTransactionViewState,
  meaningfulDraftChanges,
  normalizeUiError,
  redactSensitivePaymentData,
  saveTransactionViewState,
  TRANSACTION_VIEW_STATE_KEY,
  TRANSACTION_VIEW_STATE_TTL_MS,
  transactionViewQuery
} from "./ui-state";

describe("UI state hardening", () => {
  it("normalizes API errors with stable machine-readable codes", () => {
    const state = normalizeUiError(
      new ApiClientError({
        code: "RESOURCE_NOT_FOUND",
        message: "Missing resource.",
        requestId: "req_1",
        status: 404
      }),
      {
        description: "Fallback",
        title: "Resource unavailable"
      }
    );

    expect(state).toEqual({
      code: "RESOURCE_NOT_FOUND",
      description: "Missing resource.",
      requestId: "req_1",
      title: "Resource unavailable"
    });
  });

  it("provides reusable empty-state copy", () => {
    expect(emptyStateForCollection("payments").title).toBe("No payment attempts loaded");
    expect(emptyStateForCollection("conformance").description).toContain("conformance");
  });

  it("redacts payment payloads and wallet data recursively", () => {
    const redacted = redactSensitivePaymentData({
      nested: {
        paymentPayload: {
          authorization: "signed payload"
        },
        publicMemo: "safe"
      },
      walletAddress: "GBZXN7PIRZGNMHGAIQW7QEJWW36L5CVVNRYANMDW2G3QOF2VCR4DQSQE"
    });

    expect(redacted).toEqual({
      nested: {
        paymentPayload: "[redacted]",
        publicMemo: "safe"
      },
      walletAddress: "[redacted]"
    });
    expect(isSensitivePaymentKey("signedXdr")).toBe(true);
  });
});

describe("seller draft dirty state", () => {
  const baseline = {
    amount: "0.05",
    description: "Weather data",
    extensions: { b: 2, a: 1 },
    name: "Weather",
    type: "http",
    url: "https://example.test/weather"
  };

  it("ignores whitespace-only edits and key ordering", () => {
    expect(
      hasMeaningfulDraftChanges(
        { ...baseline, description: "  Weather data  ", extensions: { a: 1, b: 2 } },
        baseline
      )
    ).toBe(false);
  });

  it("reports the fields a seller actually changed", () => {
    expect(meaningfulDraftChanges({ ...baseline, name: "Weather v2" }, baseline)).toEqual(["name"]);
  });

  it("treats timestamps and status as non-meaningful", () => {
    const withBookkeeping = {
      ...baseline,
      createdAt: "later",
      status: "draft",
      updatedAt: "later"
    } as unknown as Parameters<typeof hasMeaningfulDraftChanges>[0];

    expect(hasMeaningfulDraftChanges(withBookkeeping, baseline)).toBe(false);
  });

  it("treats empty and undefined fields as equivalent", () => {
    expect(hasMeaningfulDraftChanges({ url: "" }, {})).toBe(false);
    expect(hasMeaningfulDraftChanges({ url: "https://example.test" }, {})).toBe(true);
  });
});

describe("transaction view state", () => {
  const now = 1_800_000_000_000;
  const view = {
    focusedTransactionId: "attempt_weather_001",
    networkContext: "demo:stellar:testnet",
    params: new URLSearchParams("transaction=attempt_weather_001&status=failed&cursor=10&memo=x"),
    scrollY: 420,
    token: "token-1"
  };
  const expected = { networkContext: view.networkContext, token: view.token };

  function memoryStorage() {
    const values = new Map<string, string>();
    return {
      getItem: (key: string) => values.get(key) ?? null,
      removeItem: (key: string) => void values.delete(key),
      setItem: (key: string, value: string) => void values.set(key, value)
    };
  }

  it("round-trips the view and stores only allowlisted query params", () => {
    const storage = memoryStorage();
    saveTransactionViewState(view, storage, now);

    expect(loadTransactionViewState(expected, storage, now + 1)).toMatchObject({
      focusedTransactionId: "attempt_weather_001",
      query: "cursor=10&status=failed",
      scrollY: 420
    });
    expect(Object.keys(JSON.parse(storage.getItem(TRANSACTION_VIEW_STATE_KEY)!)).sort()).toEqual([
      "focusedTransactionId",
      "networkContext",
      "query",
      "queryShape",
      "savedAt",
      "scrollY",
      "token"
    ]);
  });

  it("builds the same query regardless of param order", () => {
    expect(transactionViewQuery(new URLSearchParams("status=failed&assets=USDC"))).toBe(
      transactionViewQuery(new URLSearchParams("assets=USDC&status=failed"))
    );
  });

  it.each([
    ["another network context", { ...expected, networkContext: "live:stellar:pubnet" }, now + 1],
    ["an expired view", expected, now + TRANSACTION_VIEW_STATE_TTL_MS + 1],
    ["a view from the future", expected, now - 1]
  ])("removes state for %s", (_label, request, at) => {
    const storage = memoryStorage();
    saveTransactionViewState(view, storage, now);

    expect(loadTransactionViewState(request, storage, at)).toBeUndefined();
    expect(storage.getItem(TRANSACTION_VIEW_STATE_KEY)).toBeNull();
  });

  it.each([
    ["malformed JSON", () => "{"],
    [
      "another query shape",
      (raw: string) => JSON.stringify({ ...JSON.parse(raw), queryShape: "status" })
    ],
    ["unexpected fields", (raw: string) => JSON.stringify({ ...JSON.parse(raw), amount: "5" })]
  ])("removes state with %s", (_label, corrupt) => {
    const storage = memoryStorage();
    saveTransactionViewState(view, storage, now);
    storage.setItem(
      TRANSACTION_VIEW_STATE_KEY,
      corrupt(storage.getItem(TRANSACTION_VIEW_STATE_KEY)!)
    );

    expect(loadTransactionViewState(expected, storage, now + 1)).toBeUndefined();
    expect(storage.getItem(TRANSACTION_VIEW_STATE_KEY)).toBeNull();
  });

  it("does not return a view saved for another navigation", () => {
    const storage = memoryStorage();
    saveTransactionViewState(view, storage, now);

    expect(
      loadTransactionViewState({ ...expected, token: "token-2" }, storage, now + 1)
    ).toBeUndefined();
  });

  it("keeps navigation working when storage is blocked", () => {
    const storage = {
      ...memoryStorage(),
      setItem: () => {
        throw new Error("QuotaExceededError");
      }
    };

    expect(saveTransactionViewState(view, storage, now)).toBeUndefined();
  });
});
