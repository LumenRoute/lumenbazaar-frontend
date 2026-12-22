import { ChevronLeft, ChevronRight, ExternalLink, Loader2, ReceiptText } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useMemo, useRef, useState } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/surfaces";
import { ExportMenu } from "@/components/ui/export-menu";
import { VirtualizedTbody } from "@/components/ui/virtual-rows";
import { TRANSACTION_ROW_DOM_BUDGET } from "@/services/dashboard";
import { isDemoMode, loadRuntimeConfig } from "@/config/runtime";
import { useCursorPagination } from "@/hooks/useCursorPagination";
import {
  explorerTransactionUrl,
  formatPaymentAmount,
  loadSellerPaymentActivity,
  paymentActivityStatus,
  shortHash,
  exportToJSON,
  exportToCSV,
  type PaymentActivity
} from "@/services/payments";
import { generateExportFileName, triggerExport } from "@/lib/export-utils";
import { emptyStateForCollection } from "@/services/ui-state";
import { summarizeSellerEarnings } from "@/services/seller-dashboard";
import { networkLabel } from "@/config/networks";

export function SellerPayments({ sellerId = "seller_atlas_weather" }: { sellerId?: string }) {
  const mode = loadRuntimeConfig().environment;
  const searchParams = useSearchParams();
  const [isExporting, setIsExporting] = useState(false);
  const allActivity = useMemo(
    () => (isDemoMode(mode) ? loadSellerPaymentActivity(sellerId, mode) : []),
    [sellerId, mode]
  );
  const earnings = useMemo(() => summarizeSellerEarnings(allActivity), [allActivity]);

  if (!isDemoMode(mode)) {
    return (
      <>
        <PageHeader
          description="Reconcile verification attempts, settlements, failure reasons, receipts, and transaction hashes."
          title="Seller payments"
        />
        <ErrorState
          code="UNSUPPORTED_CAPABILITY"
          description="Seller payment history is not exposed by the current backend contract. No demo payments are shown in live modes."
          title="Seller payments unavailable"
        />
      </>
    );
  }

  // Scroll parent for row virtualization of the activity table.
  const activityScrollRef = useRef<HTMLDivElement>(null);

  // Track previous sellerId to reset pagination if prop changes
  const previousSellerIdRef = useRef(sellerId);
  const sellerIdChanged = previousSellerIdRef.current !== sellerId;

  // Pagination hook for cursor-based navigation
  const {
    rows: paginatedActivity,
    isLoading,
    error,
    hasNextPage,
    hasPreviousPage,
    nextPage,
    previousPage,
    resetPagination
  } = useCursorPagination({
    queryFn: async (cursor) => {
      // Implement simple cursor-based pagination
      const pageSize = 10;
      const allItems = [...allActivity].sort(
        (a, b) => new Date(b.attempt.createdAt).getTime() - new Date(a.attempt.createdAt).getTime()
      );

      let startIndex = 0;
      if (cursor) {
        startIndex = parseInt(cursor, 10);
        if (isNaN(startIndex)) {
          startIndex = 0;
        }
      }

      const items = allItems.slice(startIndex, startIndex + pageSize);
      const nextCursor =
        startIndex + pageSize < allItems.length ? (startIndex + pageSize).toString() : undefined;
      const previousCursor =
        startIndex > 0 ? Math.max(0, startIndex - pageSize).toString() : undefined;

      return {
        items,
        nextCursor,
        previousCursor
      };
    },
    getKey: (item) => item.attempt.id,
    urlSearchParams: searchParams as any
  });

  // Reset pagination if sellerId prop changes
  if (sellerIdChanged) {
    resetPagination();
    previousSellerIdRef.current = sellerId;
  }

  const handleExportJSON = useCallback(() => {
    try {
      setIsExporting(true);
      const json = exportToJSON(paginatedActivity, { sellerId }, "demo");
      triggerExport("json", json);
    } catch (error) {
      console.error("Export failed:", error);
    } finally {
      setIsExporting(false);
    }
  }, [paginatedActivity, sellerId]);

  const handleExportCSV = useCallback(() => {
    try {
      setIsExporting(true);
      const csv = exportToCSV(paginatedActivity, { sellerId }, "demo");
      triggerExport("csv", csv);
    } catch (error) {
      console.error("Export failed:", error);
    } finally {
      setIsExporting(false);
    }
  }, [paginatedActivity, sellerId]);

  const emptyState = emptyStateForCollection("payments");
  const earningsWindow =
    earnings.from !== null && earnings.to !== null
      ? `${new Date(earnings.from).toLocaleString()} \u2013 ${new Date(earnings.to).toLocaleString()}`
      : "No payment activity in this window";

  return (
    <>
      <PageHeader
        description="Reconcile verification attempts, settlements, failure reasons, receipts, and transaction hashes."
        title="Seller payments"
      />

      <div className="mb-4 flex flex-wrap gap-2">
        <Badge tone="warning">Explicit demo data</Badge>
        {paginatedActivity[0] ? (
          <Badge tone="neutral">
            Loaded {new Date(paginatedActivity[0].attempt.createdAt).toLocaleString()}
          </Badge>
        ) : null}
      </div>

      <Card className="mb-6">
        <CardHeader className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold text-slate-950">Earnings by asset</h2>
          <p className="text-sm text-slate-600">
            Settled totals grouped by network, asset code, and issuer. Window: {earningsWindow}
          </p>
        </CardHeader>
        <CardBody className="relative overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <caption className="sr-only">
              Settled payment totals per canonical asset and their status counts
            </caption>
            <thead className="text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2 font-medium">Asset</th>
                <th className="px-3 py-2 font-medium">Issuer</th>
                <th className="px-3 py-2 font-medium">Settled total</th>
                <th className="px-3 py-2 font-medium">Settled</th>
                <th className="px-3 py-2 font-medium">Pending</th>
                <th className="px-3 py-2 font-medium">Failed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {earnings.groups.length === 0 ? (
                <tr>
                  <td className="px-3 py-3 text-slate-600" colSpan={6}>
                    Totals are unavailable until payment activity loads.
                  </td>
                </tr>
              ) : (
                earnings.groups.map((group) => (
                  <tr key={`${group.network}:${group.assetCode}:${group.assetIssuer}`}>
                    <td className="px-3 py-3">
                      <p className="font-medium text-slate-950">{group.assetCode}</p>
                      <p className="mt-1 text-xs text-slate-500">{networkLabel(group.network)}</p>
                    </td>
                    <td className="max-w-[16rem] break-all px-3 py-3 text-xs text-slate-600">
                      {group.assetIssuer || "Native"}
                    </td>
                    <td className="px-3 py-3 font-medium text-slate-900">
                      {group.settledTotal === null
                        ? "Unavailable"
                        : `${group.settledTotal} ${group.assetCode}`}
                    </td>
                    <td className="px-3 py-3 text-slate-700">{group.settledCount}</td>
                    <td className="px-3 py-3 text-slate-700">{group.pendingCount}</td>
                    <td className="px-3 py-3 text-slate-700">{group.failedCount}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          {earnings.unavailable ? (
            <p className="mt-3 text-xs text-amber-700" role="status">
              Some amounts could not be aggregated and are reported as unavailable instead of
              guessed.
            </p>
          ) : null}
        </CardBody>
      </Card>

      {/* Error state for pagination */}
      {error ? (
        <Card>
          <CardBody className="flex items-start gap-3 bg-red-50 p-4">
            <div className="flex-1">
              <p className="text-sm font-medium text-red-900">{error.message}</p>
            </div>
            <Button onClick={resetPagination} size="sm" variant="secondary">
              Start over
            </Button>
          </CardBody>
        </Card>
      ) : null}

      {paginatedActivity.length === 0 && !isLoading ? (
        <EmptyState title={emptyState.title} description={emptyState.description} />
      ) : (
        <Card>
          <CardHeader className="flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <div className="flex-1">
                <h2 className="text-lg font-semibold text-slate-950">Recent activity</h2>
                <p className="text-sm text-slate-600 mt-1">
                  {paginatedActivity.length > 0
                    ? `${paginatedActivity.length} record${paginatedActivity.length !== 1 ? "s" : ""} on this page`
                    : "Loading..."}
                </p>
              </div>
              <ExportMenu
                onExportJSON={handleExportJSON}
                onExportCSV={handleExportCSV}
                disabled={paginatedActivity.length === 0}
                isLoading={isExporting}
                tooltipLabel="Export current page as JSON or CSV"
              />
            </div>
          </CardHeader>
          <CardBody className="relative">
            {isLoading && (
              <div className="absolute inset-0 flex items-center justify-center rounded-md bg-white/50 backdrop-blur-sm z-10">
                <div className="flex items-center gap-2 text-slate-600">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span className="text-sm">Loading page...</span>
                </div>
              </div>
            )}
            <div className="max-h-[70vh] overflow-auto" ref={activityScrollRef}>
              <table
                aria-rowcount={paginatedActivity.length + 1}
                className="w-full min-w-[840px] text-left text-sm"
              >
                <thead className="text-xs uppercase text-slate-500">
                  <tr aria-rowindex={1}>
                    <th className="px-3 py-2 font-medium">Attempt</th>
                    <th className="px-3 py-2 font-medium">Resource</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Amount</th>
                    <th className="px-3 py-2 font-medium">Failure</th>
                    <th className="px-3 py-2 font-medium">Evidence</th>
                  </tr>
                </thead>
                <VirtualizedTbody
                  budget={TRANSACTION_ROW_DOM_BUDGET}
                  className="divide-y divide-slate-200"
                  columnCount={6}
                  items={paginatedActivity}
                  renderRow={(item, index) => (
                    <PaymentRow activity={item} key={item.attempt.id} rowIndex={index} />
                  )}
                  rowHeight={104}
                  scrollParentRef={activityScrollRef}
                />
              </table>
            </div>
          </CardBody>

          {/* Pagination controls */}
          <div className="flex items-center justify-between border-t border-slate-200 px-6 py-4">
            <Button
              onClick={previousPage}
              disabled={!hasPreviousPage || isLoading}
              variant="secondary"
              size="sm"
              aria-label="Previous page"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              Previous
            </Button>

            <span className="text-sm text-slate-600">
              {hasPreviousPage || hasNextPage ? "Paginated view" : "Only page"}
            </span>

            <Button
              onClick={nextPage}
              disabled={!hasNextPage || isLoading}
              variant="secondary"
              size="sm"
              aria-label="Next page"
            >
              Next
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </Card>
      )}
    </>
  );
}

function PaymentRow({ activity, rowIndex }: { activity: PaymentActivity; rowIndex?: number }) {
  const status = paymentActivityStatus(activity);
  const transactionHash = activity.settlement?.transactionHash ?? activity.receipt?.transactionHash;

  return (
    <tr aria-rowindex={rowIndex === undefined ? undefined : rowIndex + 2} className="align-top">
      <td className="px-3 py-3">
        <p className="font-medium text-slate-950">{activity.attempt.id}</p>
        <p className="mt-1 break-all text-xs text-slate-500">
          {shortHash(activity.attempt.paymentHash)}
        </p>
      </td>
      <td className="px-3 py-3">
        {activity.resource ? (
          <Link
            className="font-medium text-teal-700 hover:text-teal-900"
            href={`/resources/${activity.resource.id}`}
          >
            {activity.resource.name}
          </Link>
        ) : (
          <span className="text-slate-500">Unknown resource</span>
        )}
        <p className="mt-1 text-xs text-slate-500">{activity.attempt.network}</p>
      </td>
      <td className="px-3 py-3">
        <Badge tone={paymentTone(status)}>{status}</Badge>
      </td>
      <td className="px-3 py-3 text-slate-700">
        {formatPaymentAmount(activity.attempt.amount, activity.attempt.assetCode)}
      </td>
      <td className="px-3 py-3">
        {activity.attempt.failureCode ? (
          <div className="max-w-xs">
            <Badge tone="danger">{activity.attempt.failureCode}</Badge>
            <p className="mt-1 text-xs leading-5 text-slate-600">
              {activity.attempt.failureReason}
            </p>
          </div>
        ) : (
          <span className="text-slate-500">None</span>
        )}
      </td>
      <td className="px-3 py-3">
        <div className="flex flex-wrap gap-2">
          {activity.receipt ? (
            <Link
              className="inline-flex min-h-9 items-center gap-2 rounded-md border border-slate-300 bg-white px-2 text-slate-700 hover:bg-slate-50"
              href={`/transactions?receipt=${activity.receipt.id}`}
            >
              <ReceiptText aria-hidden="true" className="h-4 w-4" />
              Receipt
            </Link>
          ) : null}
          {transactionHash ? (
            <a
              className="inline-flex min-h-9 items-center gap-2 rounded-md border border-slate-300 bg-white px-2 text-slate-700 hover:bg-slate-50"
              href={explorerTransactionUrl(activity.attempt.network, transactionHash) || ""}
              rel="noreferrer"
              target="_blank"
            >
              <ExternalLink aria-hidden="true" className="h-4 w-4" />
              Stellar
            </a>
          ) : (
            <span className="text-slate-500">Pending</span>
          )}
        </div>
      </td>
    </tr>
  );
}

function paymentTone(status: string) {
  if (status === "settled") {
    return "success";
  }

  if (status === "failed") {
    return "danger";
  }

  if (status === "verified" || status === "pending") {
    return "warning";
  }

  return "neutral";
}
