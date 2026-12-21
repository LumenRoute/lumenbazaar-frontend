import { describe, expect, it } from "vitest";

import {
  demoPaymentAttempts,
  demoReceipts,
  demoSettlements
} from "@/fixtures/lumenbazaar";
import type { PaymentActivity } from "./payments";
import { canComparePaymentRetries, retryComparisonEvidence } from "./payments";

function createActivity(id: string, overrides: Partial<PaymentActivity> = {}): PaymentActivity {
  const attempt = { ...demoPaymentAttempts[0]!, id };
  const receipt = {
    ...demoReceipts[0]!,
    id: `receipt_${id}`,
    paymentAttemptId: id
  };
  const settlement = {
    ...demoSettlements[0]!,
    id: `settlement_${id}`,
    paymentAttemptId: id
  };

  return {
    attempt,
    receipt,
    resource: undefined,
    seller: undefined,
    settlement,
    ...overrides
  };
}

function createRetryPair() {
  const first = createActivity("attempt_finalized");
  const secondAttempt = {
    ...demoPaymentAttempts[0]!,
    id: "attempt_failed_retry",
    status: "failed" as const,
    failureCode: "AUTH_EXPIRED",
    failureReason: "Authorization expired before settlement.",
    createdAt: "2026-09-02T16:01:00.000Z",
    updatedAt: "2026-09-02T16:01:30.000Z"
  };
  const second = createActivity("attempt_failed_retry", {
    attempt: secondAttempt,
    receipt: {
      ...demoReceipts[0]!,
      id: "receipt_failed_retry",
      paymentAttemptId: secondAttempt.id,
      createdAt: "2026-09-02T16:01:00.000Z",
      ledger: null,
      settledAt: null,
      status: "failed",
      transactionHash: null,
      updatedAt: "2026-09-02T16:01:30.000Z"
    },
    settlement: undefined
  });

  return { first, second };
}

describe("canComparePaymentRetries", () => {
  it("allows different attempts with consistent receipts from one session", () => {
    const { first, second } = createRetryPair();

    expect(canComparePaymentRetries(first, second)).toBe(true);
    expect(canComparePaymentRetries(second, first)).toBe(true);
  });

  it("fails closed when the session is missing, mismatched, or inconsistent", () => {
    const { first, second } = createRetryPair();
    const noReceipt = { ...second, receipt: undefined };
    const differentSession = {
      ...second,
      receipt: { ...second.receipt!, correlationId: "another-session" }
    };
    const mismatchedAttempt = {
      ...second,
      receipt: { ...second.receipt!, paymentAttemptId: "not-the-displayed-attempt" }
    };
    const differentNetwork = {
      ...second,
      attempt: { ...second.attempt, network: "stellar:pubnet" as const }
    };
    const differentResource = {
      ...second,
      attempt: { ...second.attempt, resourceId: "another-resource" }
    };

    expect(canComparePaymentRetries(first, noReceipt)).toBe(false);
    expect(canComparePaymentRetries(first, differentSession)).toBe(false);
    expect(canComparePaymentRetries(first, mismatchedAttempt)).toBe(false);
    expect(canComparePaymentRetries(first, differentNetwork)).toBe(false);
    expect(canComparePaymentRetries(first, differentResource)).toBe(false);
    expect(canComparePaymentRetries(first, first)).toBe(false);
  });

  it("does not treat a blank correlation ID as proof of a shared session", () => {
    const { first, second } = createRetryPair();
    const blankSession = {
      ...first,
      receipt: { ...first.receipt!, correlationId: "  " }
    };

    expect(canComparePaymentRetries(blankSession, second)).toBe(false);
  });
});

describe("retryComparisonEvidence", () => {
  it("compares challenge terms, settlement evidence, and lifecycle timestamps", () => {
    const { first, second } = createRetryPair();
    const evidence = retryComparisonEvidence(first, second);
    const value = (label: string) => evidence.find((item) => item.label === label);

    expect(value("Challenge amount")).toMatchObject({ first: "0.0500000", second: "0.0500000" });
    expect(value("Challenge asset")?.first).toContain("USDC");
    expect(value("Challenge destination")?.first).toBe(first.attempt.payTo);
    expect(value("Settlement amount")).toMatchObject({ first: "0.0500000", second: "0.0500000" });
    expect(value("Status")).toMatchObject({ first: "settled", second: "failed" });
    expect(value("Transaction hash")?.first).toBe(first.settlement?.transactionHash);
    expect(value("Transaction hash")?.second).toBeNull();
    expect(value("Ledger")?.second).toBeNull();
    expect(value("Attempt created at")?.second).toBe("2026-09-02T16:01:00.000Z");
    expect(value("Settled at")?.second).toBeNull();
  });

  it("keeps partial and failed evidence distinct from a finalized attempt", () => {
    const { first, second } = createRetryPair();
    const evidence = retryComparisonEvidence(first, second);

    expect(first.receipt?.status).toBe("finalized");
    expect(second.receipt?.status).toBe("failed");
    expect(evidence.find((item) => item.label === "Transaction hash")?.second).toBeNull();
    expect(evidence.find((item) => item.label === "Ledger")?.second).toBeNull();
    expect(evidence.find((item) => item.label === "Receipt created at")?.second).toBe(
      "2026-09-02T16:01:00.000Z"
    );
  });
});
