import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TransactionDashboard } from "@/components/transactions/transaction-dashboard";
import * as payments from "@/services/payments";
import type { PaymentActivity } from "@/services/payments";
import { TRANSACTION_VIEW_STATE_KEY } from "@/services/ui-state";

/**
 * Stands in for the Next.js router on top of the real jsdom history, so
 * history entries, their state, and `popstate` behave as they do in a browser.
 */
const navigation = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  let snapshot: URLSearchParams | undefined;
  let search: string | undefined;
  const notify = () => listeners.forEach((listener) => listener());

  return {
    notify,
    params() {
      if (search !== window.location.search || snapshot === undefined) {
        search = window.location.search;
        snapshot = new URLSearchParams(search);
      }
      return snapshot;
    },
    router: {
      back: () => window.history.back(),
      prefetch: () => undefined,
      push: (url: string) => {
        window.history.pushState({}, "", url);
        notify();
      },
      replace: (url: string) => {
        window.history.replaceState({}, "", url);
        notify();
      }
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  };
});

vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  return {
    usePathname: () => window.location.pathname,
    useRouter: () => navigation.router,
    useSearchParams: () =>
      useSyncExternalStore(navigation.subscribe, navigation.params, navigation.params)
  };
});

vi.mock("@/hooks/motion-context", () => ({ useMotion: () => ({ enableMotion: false }) }));

vi.mock("next/link", () => ({
  default: ({
    children,
    href,
    onNavigate,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; onNavigate?: () => void }) => (
    <a
      {...props}
      href={href}
      onClick={(event) => {
        event.preventDefault();
        onNavigate?.();
        navigation.router.push(href);
      }}
    >
      {children}
    </a>
  )
}));

function activityList(count: number, status: "failed" | "settled" = "failed"): PaymentActivity[] {
  const [template] = payments.loadPaymentActivity({}, "demo");
  return Array.from({ length: count }, (_, index) => ({
    ...template!,
    attempt: {
      ...template!.attempt,
      createdAt: new Date(Date.UTC(2026, 9, 30 - index)).toISOString(),
      id: `attempt_synthetic_${String(index).padStart(2, "0")}`,
      status
    },
    receipt: undefined,
    settlement: undefined
  })) as PaymentActivity[];
}

function trigger(id: string) {
  return document.querySelector<HTMLElement>(`[data-transaction-id="${id}"]`);
}

/** Clicks the row's resource link and unmounts the page, as a route change does. */
async function leaveThroughRow(id: string) {
  await waitFor(() => expect(trigger(id)).not.toBeNull());
  fireEvent.click(trigger(id)!.closest("tr")!.querySelector('a[href^="/resources/"]')!);
  expect(window.location.pathname).toMatch(/^\/resources\//);
  cleanup();
}

async function browserBack() {
  const popped = new Promise((resolve) =>
    window.addEventListener("popstate", resolve, { once: true })
  );
  window.history.back();
  await popped;
  act(() => navigation.notify());
}

describe("transaction view restoration", () => {
  const scrollTo = vi.fn();
  let activities: PaymentActivity[];

  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_LUMENBAZAAR_ENV", "demo");
    window.sessionStorage.clear();
    window.history.pushState({}, "", "/transactions");
    scrollTo.mockClear();
    vi.stubGlobal("scrollTo", scrollTo);
    Element.prototype.scrollIntoView = vi.fn();
    activities = activityList(12);
    vi.spyOn(payments, "loadPaymentActivity").mockImplementation((filters = {}) =>
      activities.filter(
        (item) => filters.status === undefined || item.attempt.status === filters.status
      )
    );
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    Object.defineProperty(window, "scrollY", { configurable: true, value: 0 });
  });

  it("restores filters, page, scroll, and the focused row on browser back", async () => {
    window.history.replaceState({}, "", "/transactions?status=failed&cursor=10&direction=forward");
    render(<TransactionDashboard />);
    Object.defineProperty(window, "scrollY", { configurable: true, value: 640 });
    await leaveThroughRow("attempt_synthetic_11");

    await browserBack();
    render(<TransactionDashboard />);

    await waitFor(() => expect(trigger("attempt_synthetic_11")).toHaveFocus());
    expect(screen.getByLabelText("Status")).toHaveValue("failed");
    expect(trigger("attempt_synthetic_00")).toBeNull();
    expect(scrollTo).toHaveBeenCalledWith(0, 640);
  });

  it("restores the same view when returning through an in-app link", async () => {
    window.history.replaceState({}, "", "/transactions?status=failed&cursor=10&direction=forward");
    render(<TransactionDashboard />);
    await leaveThroughRow("attempt_synthetic_10");

    navigation.router.push("/transactions");
    render(<TransactionDashboard />);

    await waitFor(() => expect(trigger("attempt_synthetic_10")).toHaveFocus());
    expect(screen.getByLabelText("Status")).toHaveValue("failed");
    expect(window.location.search).toContain("cursor=10");
    expect(trigger("attempt_synthetic_00")).toBeNull();
  });

  it("shows exactly one page when browser navigation changes the cursor", async () => {
    render(<TransactionDashboard />);
    await waitFor(() => expect(trigger("attempt_synthetic_00")).not.toBeNull());

    act(() => navigation.router.push("/transactions?cursor=10&direction=forward"));
    await waitFor(() => expect(trigger("attempt_synthetic_11")).not.toBeNull());
    expect(trigger("attempt_synthetic_00")).toBeNull();

    await browserBack();
    await waitFor(() => expect(trigger("attempt_synthetic_00")).not.toBeNull());
    expect(trigger("attempt_synthetic_11")).toBeNull();
  });

  it("stops loading once a page is shown", async () => {
    render(<TransactionDashboard />);
    await waitFor(() => expect(trigger("attempt_synthetic_00")).not.toBeNull());
    await new Promise((resolve) => setTimeout(resolve, 30));

    const calls = vi.mocked(payments.loadPaymentActivity).mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(vi.mocked(payments.loadPaymentActivity).mock.calls).toHaveLength(calls);
  });

  it("does not apply saved state to a direct link with its own query", async () => {
    render(<TransactionDashboard />);
    await leaveThroughRow("attempt_synthetic_03");

    navigation.router.push("/transactions?status=failed");
    render(<TransactionDashboard />);

    await waitFor(() => expect(trigger("attempt_synthetic_03")).not.toBeNull());
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(trigger("attempt_synthetic_03")).not.toHaveFocus();
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("focuses the results when the saved row is no longer listed", async () => {
    render(<TransactionDashboard />);
    await leaveThroughRow("attempt_synthetic_02");
    activities = activities.filter((item) => item.attempt.id !== "attempt_synthetic_02");

    await browserBack();
    render(<TransactionDashboard />);

    // Role queries over the whole table are too slow to repeat inside `waitFor`.
    await waitFor(() => expect(document.querySelector("[data-transaction-results]")).toHaveFocus());
    expect(screen.getByRole("region", { name: "Scrollable payment activity table" })).toHaveFocus();
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("drops saved state when the network context changed", async () => {
    render(<TransactionDashboard />);
    await leaveThroughRow("attempt_synthetic_02");
    const stored = JSON.parse(window.sessionStorage.getItem(TRANSACTION_VIEW_STATE_KEY)!);
    window.sessionStorage.setItem(
      TRANSACTION_VIEW_STATE_KEY,
      JSON.stringify({ ...stored, networkContext: "demo:stellar:other" })
    );

    await browserBack();
    render(<TransactionDashboard />);

    await waitFor(() => expect(trigger("attempt_synthetic_02")).not.toBeNull());
    await waitFor(() =>
      expect(window.sessionStorage.getItem(TRANSACTION_VIEW_STATE_KEY)).toBeNull()
    );
    expect(trigger("attempt_synthetic_02")).not.toHaveFocus();
  });

  it("closes the detail panel on browser back and returns focus to its row", async () => {
    render(<TransactionDashboard />);
    await waitFor(() => expect(trigger("attempt_synthetic_04")).not.toBeNull());
    fireEvent.click(trigger("attempt_synthetic_04")!);
    expect(await screen.findByRole("dialog")).toBeInTheDocument();

    await browserBack();

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(window.location.pathname).toBe("/transactions");
    await waitFor(() => expect(trigger("attempt_synthetic_04")).toHaveFocus());
  });

  it("closes a directly linked detail panel without leaving the page", async () => {
    window.history.replaceState({}, "", "/transactions?transaction=attempt_synthetic_01");
    const back = vi.spyOn(window.history, "back");
    render(<TransactionDashboard />);

    fireEvent.click(await screen.findByRole("button", { name: "Close transaction details" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(back).not.toHaveBeenCalled();
    expect(window.location.search).not.toContain("transaction=");
  });
});
