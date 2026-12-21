import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  demoPaymentAttempts,
  demoReceipts,
  demoSettlements
} from "@/fixtures/lumenbazaar";
import type { PaymentActivity } from "@/services/payments";
import { RetryComparison } from "./retry-comparison";

function createRetryPair(): [PaymentActivity, PaymentActivity] {
  const firstAttempt = { ...demoPaymentAttempts[0]!, id: "attempt_finalized" };
  const first: PaymentActivity = {
    attempt: firstAttempt,
    receipt: {
      ...demoReceipts[0]!,
      id: "receipt_finalized",
      paymentAttemptId: firstAttempt.id
    },
    resource: undefined,
    seller: undefined,
    settlement: {
      ...demoSettlements[0]!,
      id: "settlement_finalized",
      paymentAttemptId: firstAttempt.id
    }
  };
  const secondAttempt = {
    ...demoPaymentAttempts[0]!,
    id: "attempt_failed_retry",
    status: "failed" as const,
    failureCode: "AUTH_EXPIRED",
    failureReason: "Authorization expired before settlement.",
    createdAt: "2026-09-02T16:01:00.000Z",
    updatedAt: "2026-09-02T16:01:30.000Z"
  };
  const second: PaymentActivity = {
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
    resource: undefined,
    seller: undefined,
    settlement: undefined
  };

  return [first, second];
}

describe("RetryComparison", () => {
  it("shows changed and unchanged terms plus partial failed/finalized evidence", () => {
    const [first, second] = createRetryPair();
    const { container } = render(
      <RetryComparison first={first} onClose={vi.fn()} second={second} />
    );

    expect(screen.getByRole("heading", { name: "Retry evidence comparison" })).toBeVisible();
    expect(screen.getByText(/do not determine payment validity/i)).toBeVisible();
    const changedRow = container.querySelector('tr[data-evidence-state="changed"]');
    expect(changedRow).not.toBeNull();
    expect(changedRow).toHaveTextContent("Attempt status");
    expect(changedRow).toHaveTextContent("settled");
    expect(changedRow).toHaveTextContent("failed");

    const statusRow = Array.from(container.querySelectorAll("tr")).find((row) =>
      row.textContent?.startsWith("Status")
    );
    expect(statusRow).toHaveAttribute("data-evidence-state", "changed");

    const assetRow = Array.from(container.querySelectorAll("tr")).find((row) =>
      row.textContent?.startsWith("Challenge asset")
    );
    expect(assetRow).toHaveAttribute("data-evidence-state", "unchanged");
    expect(screen.getAllByText("Evidence not recorded").length).toBeGreaterThan(0);
    expect(screen.getByText("attempt_finalized")).toBeVisible();
    expect(screen.getByText("attempt_failed_retry")).toBeVisible();
  });

  it("does not render a comparison when the session evidence is unrelated", () => {
    const [first, second] = createRetryPair();
    const unrelated = {
      ...second,
      receipt: { ...second.receipt!, correlationId: "another-session" }
    };

    const { container } = render(
      <RetryComparison first={first} onClose={vi.fn()} second={unrelated} />
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "matching payment-session evidence could not be verified"
    );
    expect(container.querySelector("table")).toBeNull();
  });

  it("lets users close the comparison", () => {
    const [first, second] = createRetryPair();
    const onClose = vi.fn();

    render(<RetryComparison first={first} onClose={onClose} second={second} />);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    expect(onClose).toHaveBeenCalledOnce();
  });
});
