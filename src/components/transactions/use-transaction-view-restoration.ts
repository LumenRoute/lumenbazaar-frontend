"use client";

import { useCallback, useEffect, useRef } from "react";

import {
  loadTransactionViewState,
  saveTransactionViewState,
  transactionViewQuery,
  type TransactionViewState
} from "@/services/ui-state";

/** Marks the browser history entry that a saved view belongs to. */
const HISTORY_TOKEN_KEY = "lumenbazaarTransactionView";

/**
 * Set when a transaction row link leaves the page. It lives in memory only, so
 * opening a direct link in a new document can never pick it up.
 */
let inAppReturnToken: string | undefined;

/**
 * Finds the view to restore when the page is reached again through an in-app
 * link. A link that carries its own filters, cursor, selection, or receipt is
 * a direct link and keeps exactly what it asks for.
 */
export function peekInAppReturn(
  params: URLSearchParams,
  networkContext: string
): TransactionViewState | undefined {
  if (inAppReturnToken === undefined || params.toString() !== "") {
    return undefined;
  }

  // Browser back lands on the marked history entry and is handled from there.
  if (historyToken() !== undefined) {
    return undefined;
  }

  return loadTransactionViewState({ networkContext, token: inAppReturnToken });
}

/** Moves focus to a transaction row, or to the results when the row is gone. */
export function focusTransaction(transactionId: string): "row" | "results" | "none" {
  const row = [...document.querySelectorAll<HTMLElement>("[data-transaction-id]")].find(
    (element) => element.dataset.transactionId === transactionId
  );

  if (row !== undefined) {
    row.focus({ preventScroll: true });
    return "row";
  }

  const results = document.querySelector<HTMLElement>("[data-transaction-results]");
  results?.focus({ preventScroll: true });
  return results === null ? "none" : "results";
}

/**
 * Runs after the app shell has moved focus to the page heading, which it does
 * one frame after every route change.
 */
export function afterRouteFocus(callback: () => void) {
  requestAnimationFrame(() => requestAnimationFrame(callback));
}

export function useTransactionViewRestoration({
  filterSignature,
  inAppReturn,
  networkContext,
  rowCount
}: {
  filterSignature: string;
  inAppReturn: TransactionViewState | undefined;
  networkContext: string;
  rowCount: number;
}) {
  // `undefined` means not checked yet, `null` means nothing (left) to restore.
  const pending = useRef<TransactionViewState | null | undefined>(undefined);
  const initialSignature = useRef(filterSignature);

  useEffect(() => {
    if (pending.current !== undefined) {
      return;
    }

    const token = historyToken();
    const fromHistory =
      token === undefined ? undefined : loadTransactionViewState({ networkContext, token });
    const query = transactionViewQuery(new URLSearchParams(window.location.search));

    pending.current = inAppReturn ?? (fromHistory?.query === query ? fromHistory : null);
    inAppReturnToken = undefined;
  }, [inAppReturn, networkContext]);

  useEffect(() => {
    const view = pending.current;

    if (!view) {
      return;
    }

    // The visitor already asked for another result set, so the saved row no longer applies.
    if (initialSignature.current !== filterSignature) {
      pending.current = null;
      return;
    }

    if (rowCount === 0) {
      return;
    }

    pending.current = null;

    afterRouteFocus(() => {
      if (focusTransaction(view.focusedTransactionId) !== "row") {
        return;
      }

      window.scrollTo(0, view.scrollY);
      revealFocusedRow();
    });
  }, [filterSignature, rowCount]);

  return useCallback(
    (transactionId: string, { leavingPage }: { leavingPage: boolean }) => {
      const token = createToken();
      const saved = saveTransactionViewState({
        focusedTransactionId: transactionId,
        networkContext,
        params: new URLSearchParams(window.location.search),
        scrollY: window.scrollY,
        token
      });

      if (saved === undefined) {
        return;
      }

      window.history.replaceState(
        { ...(window.history.state as Record<string, unknown> | null), [HISTORY_TOKEN_KEY]: token },
        ""
      );
      inAppReturnToken = leavingPage ? token : undefined;
    },
    [networkContext]
  );
}

/** The layout can differ from when the view was saved, so never leave focus off screen. */
function revealFocusedRow() {
  const element = document.activeElement;
  const bounds = element?.getBoundingClientRect();

  if (bounds && (bounds.top < 0 || bounds.bottom > window.innerHeight)) {
    element?.scrollIntoView({ block: "center" });
  }
}

function historyToken(): string | undefined {
  const state = window.history.state as Record<string, unknown> | null;
  const token = state?.[HISTORY_TOKEN_KEY];
  return typeof token === "string" ? token : undefined;
}

function createToken(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
