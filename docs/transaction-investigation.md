# Transaction investigation

The transactions workspace supports composable filters, local saved views, and a deep-linkable
detail panel.

## Filters and URL state

Filters are defined by `transactionFiltersSchema` in `src/services/transaction-filters.ts`:

| Parameter  | Values                                                 |
| ---------- | ------------------------------------------------------ |
| `status`   | `received`, `verified`, `pending`, `settled`, `failed` |
| `network`  | `stellar:testnet`, `stellar:pubnet`                    |
| `assets`   | Comma-separated alphanumeric asset codes               |
| `sellers`  | Comma-separated seller identifiers                     |
| `dateFrom` | `YYYY-MM-DD`, inclusive                                |
| `dateTo`   | `YYYY-MM-DD`, inclusive                                |

- Dates are valid calendar days and `dateFrom` must be on or before `dateTo`.
- Filters are validated before a query runs. An invalid draft renders an inline alert and does not
  issue a request.
- `withTransactionFilters` rewrites only filter keys, preserving `cursor`, `direction`, and
  `transaction`. Existing cursor semantics and shared detail links therefore survive filter edits.
- Legacy `asset`, `sellerId`, and `date` params are accepted when read; `date` maps to an inclusive
  single-day range.

## Saved views

Saved views are local-only (`lumenbazaar.frontend.transaction-views.v1`) and validated on load and
save. They store filters only — never cursors or payment payloads. Applying a view restores its
filters and restarts the list at the first page; cursor navigation continues to work normally.

## Detail panel

Selecting **View details** adds `?transaction=<attempt-id>` to the URL. The panel:

- keeps the transaction list mounted and preserves its scroll position
- copies filter and cursor params into shareable links without adding private data
- opens as its own history entry, so browser back closes it and returns to the list
- closes on Escape, the close button, or browser back, then restores focus to the originating row
  trigger
- distinguishes **Transaction not found** from **Transaction not authorized** (records whose seller
  is outside the reviewed workspace) instead of rendering an empty record

## Returning to the list

Leaving through a row's resource link, or opening its details, remembers the view so that coming
back restores it:

- Browser back restores the filters and cursor from the history entry, then scroll and focus on the
  row that was opened.
- An in-app link to `/transactions` without filters restores the last view in the same way. A link
  that carries its own filters, a typed URL, and a reload are never overridden.
- If the row is no longer in the results, focus moves to the results region instead.

The view is kept in `sessionStorage` (`lumenbazaar.frontend.transaction-view.v1`) for 30 minutes.
It holds only the allowlisted filter and cursor params, the attempt identifier, the scroll position,
and the environment and network it belongs to. It never holds payment payloads. State that is
malformed, expired, or from another environment or network is removed instead of applied.

## Coverage

- `src/services/transaction-filters.test.ts` covers boundary dates, multiple assets and sellers,
  validation failures, URL round-tripping with cursors, and saved-view storage.
- `src/services/transaction-detail.test.ts` covers found, missing, unauthorized, and URL helper
  behavior.

## Retry evidence comparison

The transaction table offers **Compare same-session retry** only when both attempts have receipts
with the same non-empty correlation ID, each receipt points to its displayed attempt, and both
records agree on the supported network. Missing or inconsistent session evidence disables the
comparison. The comparison is read-only: it shows challenge terms and available receipt/settlement
evidence side by side, labels missing values explicitly, and does not infer validity from changes.

`src/services/payments.retry-comparison.test.ts` and
`src/components/transactions/retry-comparison.test.tsx` cover session validation, partial evidence,
and failed/finalized attempts. `tests/e2e/retry-comparison.spec.ts` exercises the flow under both the
desktop and mobile Playwright projects.
