import { z } from "zod";

import { ApiClientError } from "@/services/api/client";
import {
  DEFAULT_EXPORT_COLUMNS,
  EXPORT_TIMEZONES,
  resolveExportColumns
} from "@/services/payments";

export type UiErrorState = {
  code: string;
  description: string;
  requestId?: string;
  title: string;
};

export type EmptyCollection = "conformance" | "payments" | "resources";

export function normalizeUiError(
  error: unknown,
  fallback: {
    code?: string;
    description: string;
    title: string;
  }
): UiErrorState {
  if (error instanceof ApiClientError) {
    return {
      code: error.code,
      description: error.message,
      requestId: error.requestId,
      title: fallback.title
    };
  }

  if (error instanceof Error) {
    return {
      code: fallback.code ?? "REQUEST_FAILED",
      description: error.message,
      title: fallback.title
    };
  }

  return {
    code: fallback.code ?? "REQUEST_FAILED",
    description: fallback.description,
    title: fallback.title
  };
}

export function emptyStateForCollection(collection: EmptyCollection) {
  switch (collection) {
    case "conformance":
      return {
        description: "Run the backend conformance suite to publish reviewer-facing evidence.",
        title: "No conformance run available"
      };
    case "payments":
      return {
        description: "Verification and settlement activity will appear after paid requests run.",
        title: "No payment attempts loaded"
      };
    case "resources":
      return {
        description:
          "Publish a resource or broaden the filters to include draft and inactive items.",
        title: "No resources loaded"
      };
  }
}

export function redactSensitivePaymentData(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitivePaymentData(item));
  }

  if (typeof value !== "object" || value === null) {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [
      key,
      isSensitivePaymentKey(key) ? "[redacted]" : redactSensitivePaymentData(entry)
    ])
  );
}

export function isSensitivePaymentKey(key: string) {
  const normalized = key.toLowerCase();

  return [
    "apikey",
    "api_key",
    "authorization",
    "bearer",
    "cookie",
    "credential",
    "mnemonic",
    "password",
    "paymentpayload",
    "privatekey",
    "secret",
    "seed",
    "signature",
    "signedxdr",
    "token",
    "walletaddress",
    "xdr"
  ].some((sensitiveKey) => normalized.includes(sensitiveKey));
}

/**
 * Draft fields a seller can edit. Timestamps and internal status are excluded so
 * autosave bookkeeping never counts as an unsaved change.
 */
export const MEANINGFUL_DRAFT_FIELDS = [
  "name",
  "description",
  "type",
  "url",
  "routeTemplate",
  "network",
  "assetCode",
  "assetIssuer",
  "amount",
  "payTo",
  "inputSchema",
  "outputSchema",
  "extensions"
] as const;

export type ComparableDraft = Partial<Record<(typeof MEANINGFUL_DRAFT_FIELDS)[number], unknown>>;

/**
 * Lists the editable fields whose values differ from the saved baseline.
 * Whitespace-only string edits and key ordering in nested schemas are ignored,
 * so a warning is only shown for changes a seller would recognize.
 */
export function meaningfulDraftChanges(
  draft: ComparableDraft | null | undefined,
  baseline: ComparableDraft | null | undefined
): string[] {
  return MEANINGFUL_DRAFT_FIELDS.filter(
    (field) => stableValue(draft?.[field]) !== stableValue(baseline?.[field])
  );
}

export function hasMeaningfulDraftChanges(
  draft: ComparableDraft | null | undefined,
  baseline: ComparableDraft | null | undefined
): boolean {
  return meaningfulDraftChanges(draft, baseline).length > 0;
}

export const TRANSACTION_EXPORT_PREFERENCES_KEY =
  "lumenbazaar.frontend.transaction-export-preferences.v1";

type StorageLike = Pick<Storage, "getItem" | "setItem">;

export type TransactionExportPreferences = {
  columns: string[];
  timezone: string;
};

export const DEFAULT_TRANSACTION_EXPORT_PREFERENCES: TransactionExportPreferences = {
  columns: [...DEFAULT_EXPORT_COLUMNS],
  timezone: "UTC"
};

function normalizeTimezonePreference(timezone: unknown): string {
  return typeof timezone === "string" && (EXPORT_TIMEZONES as readonly string[]).includes(timezone)
    ? timezone
    : "UTC";
}

/**
 * Loads non-sensitive export display preferences from local storage.
 * Only allowlisted column IDs and known timezones are accepted; anything else
 * falls back to safe defaults.
 */
export function loadTransactionExportPreferences(
  storage: StorageLike | undefined = browserStorage()
): TransactionExportPreferences {
  const raw = storage?.getItem(TRANSACTION_EXPORT_PREFERENCES_KEY);

  if (raw === null || raw === undefined) {
    return {
      columns: [...DEFAULT_TRANSACTION_EXPORT_PREFERENCES.columns],
      timezone: DEFAULT_TRANSACTION_EXPORT_PREFERENCES.timezone
    };
  }

  try {
    const parsed = JSON.parse(raw) as { columns?: unknown; timezone?: unknown };
    const columns = Array.isArray(parsed.columns)
      ? resolveExportColumns(
          parsed.columns.filter((item): item is string => typeof item === "string")
        )
      : [...DEFAULT_TRANSACTION_EXPORT_PREFERENCES.columns];

    return {
      columns,
      timezone: normalizeTimezonePreference(parsed.timezone)
    };
  } catch {
    return {
      columns: [...DEFAULT_TRANSACTION_EXPORT_PREFERENCES.columns],
      timezone: DEFAULT_TRANSACTION_EXPORT_PREFERENCES.timezone
    };
  }
}

/**
 * Persists only display preferences: allowlisted export columns and timezone.
 * Sensitive identifiers can never be stored or enabled.
 */
export function saveTransactionExportPreferences(
  preferences: TransactionExportPreferences,
  storage: StorageLike | undefined = browserStorage()
): TransactionExportPreferences {
  const sanitized: TransactionExportPreferences = {
    columns: resolveExportColumns(preferences.columns),
    timezone: normalizeTimezonePreference(preferences.timezone)
  };

  storage?.setItem(TRANSACTION_EXPORT_PREFERENCES_KEY, JSON.stringify(sanitized));
  return sanitized;
}

export const TRANSACTION_VIEW_STATE_KEY = "lumenbazaar.frontend.transaction-view.v1";
export const TRANSACTION_VIEW_STATE_TTL_MS = 30 * 60 * 1000;

/** URL params that define the visible transaction result set, in canonical order. */
const TRANSACTION_VIEW_PARAMS = [
  "assets",
  "cursor",
  "dateFrom",
  "dateTo",
  "direction",
  "network",
  "sellers",
  "status"
] as const;

/** Changes whenever the params above change, which expires state saved by older builds. */
const TRANSACTION_VIEW_QUERY_SHAPE = TRANSACTION_VIEW_PARAMS.join("|");

type RemovableStorageLike = StorageLike & Pick<Storage, "removeItem">;

const transactionViewStateSchema = z
  .object({
    focusedTransactionId: z.string().min(1).max(200),
    networkContext: z.string().min(1).max(200),
    query: z.string().max(4096),
    queryShape: z.literal(TRANSACTION_VIEW_QUERY_SHAPE),
    savedAt: z.number().finite(),
    scrollY: z.number().finite().nonnegative(),
    token: z.string().min(1).max(100)
  })
  .strict();

/**
 * Restorable transaction view: which result set was visible, where it was
 * scrolled, and which row was opened. Row contents are never part of it.
 */
export type TransactionViewState = z.infer<typeof transactionViewStateSchema>;

/** Reduces a URL query to the params that define the transaction result set. */
export function transactionViewQuery(params: URLSearchParams): string {
  const view = new URLSearchParams();

  for (const key of TRANSACTION_VIEW_PARAMS) {
    const value = params.get(key);
    if (value) view.set(key, value);
  }

  return view.toString();
}

export function saveTransactionViewState(
  view: {
    focusedTransactionId: string;
    networkContext: string;
    params: URLSearchParams;
    scrollY: number;
    token: string;
  },
  storage: RemovableStorageLike | undefined = browserSessionStorage(),
  now: number = Date.now()
): TransactionViewState | undefined {
  const parsed = transactionViewStateSchema.safeParse({
    focusedTransactionId: view.focusedTransactionId,
    networkContext: view.networkContext,
    query: transactionViewQuery(view.params),
    queryShape: TRANSACTION_VIEW_QUERY_SHAPE,
    savedAt: now,
    scrollY: Math.max(0, view.scrollY),
    token: view.token
  });

  if (!parsed.success || storage === undefined) {
    return undefined;
  }

  try {
    storage.setItem(TRANSACTION_VIEW_STATE_KEY, JSON.stringify(parsed.data));
  } catch {
    // Storage can be full or blocked. Navigation must still work without restoration.
    return undefined;
  }

  return parsed.data;
}

/**
 * Loads the saved view for one navigation token. State that is malformed, too
 * old, or saved under another query shape or network context is removed, so it
 * can never be applied to a result set it does not describe.
 */
export function loadTransactionViewState(
  expected: { networkContext: string; token: string },
  storage: RemovableStorageLike | undefined = browserSessionStorage(),
  now: number = Date.now()
): TransactionViewState | undefined {
  const raw = storage?.getItem(TRANSACTION_VIEW_STATE_KEY);

  if (storage === undefined || raw === null || raw === undefined) {
    return undefined;
  }

  const parsed = transactionViewStateSchema.safeParse(parseJson(raw));
  const age = parsed.success ? now - parsed.data.savedAt : Number.NaN;

  if (
    !parsed.success ||
    parsed.data.networkContext !== expected.networkContext ||
    !(age >= 0 && age <= TRANSACTION_VIEW_STATE_TTL_MS)
  ) {
    storage.removeItem(TRANSACTION_VIEW_STATE_KEY);
    return undefined;
  }

  return parsed.data.token === expected.token ? parsed.data : undefined;
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

function browserSessionStorage(): RemovableStorageLike | undefined {
  if (typeof window === "undefined") {
    return undefined;
  }

  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}

function browserStorage(): StorageLike | undefined {
  if (typeof window === "undefined") {
    return undefined;
  }

  return window.localStorage;
}

function stableValue(value: unknown): string {
  return JSON.stringify(normalizeComparableValue(value)) ?? "undefined";
}

function normalizeComparableValue(value: unknown): unknown {
  if (value === undefined) {
    return null;
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length === 0 ? null : trimmed;
  }

  if (Array.isArray(value)) {
    return value.map(normalizeComparableValue);
  }

  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(
      Object.keys(value as Record<string, unknown>)
        .sort()
        .map((key) => [key, normalizeComparableValue((value as Record<string, unknown>)[key])])
    );
  }

  return value;
}
