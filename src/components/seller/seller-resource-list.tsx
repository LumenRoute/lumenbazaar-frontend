"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, CheckSquare, Eye, Pencil, RotateCcw, Square } from "lucide-react";
import { updateSellerResourcesStatus, type BulkResourceStatusOutcome } from "@/services/seller-dashboard";
import { Ban, Copy, Eye, Pencil, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { DataFreshnessBadge } from "@/components/ui/data-freshness-badge";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/surfaces";
import { isDemoMode, loadRuntimeConfig } from "@/config/runtime";
import type { Resource, ResourceStatus } from "@/services/api/schemas";
import { queryKeys } from "@/services/api/query";
import { formatPaymentAmount, loadSellerResourceSnapshot, shortHash } from "@/services/payments";
import {
  ResourceLifecycleError,
  resourceLifecycleCoordinator,
  type ResourceLifecycleAction
} from "@/services/resource-lifecycle";
import { emptyStateForCollection, normalizeUiError } from "@/services/ui-state";

import { useSellerSession } from "./seller-session-provider";

const statusOptions: Array<{ label: string; value: ResourceStatus | "all" }> = [
  { label: "All", value: "all" },
  { label: "Active", value: "active" },
  { label: "Draft", value: "draft" },
  { label: "Inactive", value: "inactive" }
];

type LifecycleDialog = {
  action: ResourceLifecycleAction;
  resource: Resource;
};

export function SellerResourceList({ sellerId = "seller_atlas_weather" }: { sellerId?: string }) {
  const mode = loadRuntimeConfig().environment;
  const demo = isDemoMode(mode);
  const { canMutate } = useSellerSession();
  const [status, setStatus] = useState<ResourceStatus | "all">("all");
  const [dialog, setDialog] = useState<LifecycleDialog | null>(null);
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [ineligibleIds, setIneligibleIds] = useState<Set<string>>(new Set());
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDialog, setBulkDialog] = useState<ResourceStatus | null>(null);
  const [bulkOutcome, setBulkOutcome] = useState<BulkResourceStatusOutcome | null>(null);
  const emptyState = emptyStateForCollection("resources");
  const filters = { mode, sellerId, status };
  const {
    data,
    error: queryError,
    isLoading,
    refetch
  } = useQuery({
    queryFn: () =>
      loadSellerResourceSnapshot(
        { sellerId, ...(status === "all" ? {} : { status }) },
        undefined,
        mode
      ),
    queryKey: queryKeys.resources(filters)
  });
  const resources = data?.resources ?? [];

  if (isLoading) return <LoadingState label="Loading seller resources" />;

  function openDialog(action: ResourceLifecycleAction, resource: Resource) {
    setDialog({ action, resource });
    setReason("");
    setConfirmed(false);
    setError(null);
    setNotice(null);
  }

  function closeDialog() {
    if (pendingId !== null) return;
    setDialog(null);
    setError(null);
  }

  function toggleSelectAll() {
    if (selectedIds.size === resources.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(resources.map((r) => r.id)));
    }
  }

  function toggleSelectResource(id: string) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  async function submitBulkMutation(targetStatus: ResourceStatus) {
    if (selectedIds.size === 0) return;
    setPendingId("bulk");
    setError(null);
    try {
      const outcome = await updateSellerResourcesStatus(
        Array.from(selectedIds),
        targetStatus,
        sellerId,
        mode
      );
      setBulkOutcome(outcome);
      setBulkDialog(null);
      setSelectedIds(new Set());
      setNotice(
        `Bulk update completed: ${outcome.succeededCount} succeeded, ${outcome.failedCount} failed.`
      );
      await queryClient.invalidateQueries({ queryKey: queryKeys.resources(filters) });
      await refetch();
    } catch (caught) {
      setError({
        code: "BULK_ACTION_FAILED",
        message: caught instanceof Error ? caught.message : "Bulk action failed"
      });
    } finally {
      setPendingId(null);
    }
  }

  async function submitMutation() {
    if (dialog === null) return;
    setPendingId(dialog.resource.id);
    setError(null);
    try {
      const input = {
        confirmation: confirmed,
        mode,
        reason,
        resource: dialog.resource
      };
      const outcome =
        dialog.action === "disable"
          ? await resourceLifecycleCoordinator.disable(input)
          : await resourceLifecycleCoordinator.restore(input);

      // Only mutate the visible list after the accepted result is applied by a
      // refetch; no optimistic status change is shown.
      setDialog(null);
      setNotice(
        `${outcome.resource.name} was ${
          outcome.action === "disable" ? "removed from discovery" : "restored to discovery"
        }.`
      );
      await queryClient.invalidateQueries({ queryKey: queryKeys.resources(filters) });
      await refetch();
    } catch (caught) {
      const lifecycleError =
        caught instanceof ResourceLifecycleError
          ? caught
          : new ResourceLifecycleError({
              code: "BACKEND_UNAVAILABLE",
              message: caught instanceof Error ? caught.message : "The change was not confirmed."
            });

      setError({ code: lifecycleError.code, message: lifecycleError.message });

      if (lifecycleError.code === "RESTORE_INELIGIBLE") {
        setIneligibleIds((current) => new Set([...current, dialog.resource.id]));
      }
      if (lifecycleError.code === "RESOURCE_CONFLICT") {
        setDialog(null);
        setNotice("This list was out of date. It has been refreshed; review the change again.");
        await queryClient.invalidateQueries({ queryKey: queryKeys.resources(filters) });
        await refetch();
      }
    } finally {
      setPendingId(null);
    }
  }

  return (
    <>
      <PageHeader
        actions={
          <Link
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-md border border-teal-700 bg-teal-700 px-3 py-2 text-sm font-medium text-white shadow-sm hover:bg-teal-800"
            href="/seller/new-resource"
          >
            New resource
          </Link>
        }
        description="Manage draft, active, and inactive paid resources owned by the current seller."
        title="Seller resources"
      />

      <div className="space-y-4">
        {notice !== null ? (
          <div
            className="rounded-md border border-teal-200 bg-teal-50 p-3 text-sm text-teal-900"
            role="status"
          >
            {notice}
          </div>
        ) : null}
        {data === undefined ? (
          <ErrorState
            {...normalizeUiError(queryError, {
              code: "BACKEND_UNAVAILABLE",
              description: "Seller resources could not be verified against the configured backend.",
              title: "Seller resources unavailable"
            })}
            onRetry={() => void refetch()}
          />
        ) : null}
        {data !== undefined ? (
          <Card>
            <CardBody className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="break-all text-sm font-medium text-slate-950">{sellerId}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Badge tone={data.source === "api" ? "success" : "warning"}>
                    {data.source === "api" ? "Live API data" : "Explicit demo data"}
                  </Badge>
                  <DataFreshnessBadge observedAt={data.fetchedAt} source={data.source} />
                </div>
              </div>
              <div className="flex flex-col gap-2 md:items-end">
              <div
                className="flex flex-wrap gap-2"
                role="group"
                aria-label="Filter resource status"
              >
                {statusOptions.map((option) => (
                  <Button
                    key={option.value}
                    className="min-w-20"
                    onClick={() => setStatus(option.value)}
                    type="button"
                    variant={status === option.value ? "primary" : "secondary"}
                  >
                    {option.label}
                  </Button>
                ))}
              </div>
                {demo && canMutate && resources.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-2 pt-2">
                    <span className="text-xs text-slate-600">
                      {selectedIds.size} selected
                    </span>
                    <Button
                      className="min-h-8 text-xs"
                      disabled={selectedIds.size === 0}
                      onClick={() => setBulkDialog("inactive")}
                      type="button"
                      variant="secondary"
                    >
                      Disable selected
                    </Button>
                    <Button
                      className="min-h-8 text-xs"
                      disabled={selectedIds.size === 0}
                      onClick={() => setBulkDialog("active")}
                      type="button"
                      variant="secondary"
                    >
                      Restore selected
                    </Button>
                  </div>
                ) : null}
              </div>
            </CardBody>
          </Card>
        ) : null}

        {bulkOutcome !== null ? (
          <Card className="border-teal-200 bg-teal-50/50">
            <CardHeader>
              <h3 className="text-sm font-semibold text-teal-950">Bulk action review results</h3>
            </CardHeader>
            <CardBody className="space-y-2 text-xs text-teal-900">
              <p>
                Succeeded: {bulkOutcome.succeededCount} | Failed: {bulkOutcome.failedCount}
              </p>
              <div className="space-y-1">
                {bulkOutcome.results.map((res) => (
                  <div key={res.resourceId} className="flex items-center justify-between border-t border-teal-200 pt-1">
                    <span className="font-mono">{res.resourceId}</span>
                    <span className={res.success ? "text-teal-800 font-medium" : "text-red-700 font-medium"}>
                      {res.success ? `Success (${res.status})` : `Failed (${res.error})`}
                    </span>
                  </div>
                ))}
              </div>
              <Button
                className="mt-2 min-h-8 text-xs"
                onClick={() => setBulkOutcome(null)}
                type="button"
                variant="secondary"
              >
                Dismiss results
              </Button>
            </CardBody>
          </Card>
        ) : null}

        {data !== undefined ? (
          resources.length === 0 ? (
            <EmptyState title={emptyState.title} description={emptyState.description} />
          ) : (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <h2 className="text-lg font-semibold text-slate-950">Resource inventory</h2>
                {demo && canMutate ? (
                  <Button
                    className="min-h-8 text-xs"
                    onClick={toggleSelectAll}
                    type="button"
                    variant="secondary"
                  >
                    {selectedIds.size === resources.length ? "Deselect all" : "Select all visible"}
                  </Button>
                ) : null}
              </CardHeader>
              <CardBody className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="text-xs uppercase text-slate-500">
                    <tr>
                      {demo && canMutate ? (
                        <th className="w-10 px-3 py-2 font-medium">
                          <span className="sr-only">Select</span>
                        </th>
                      ) : null}
                      <th className="px-3 py-2 font-medium">Resource</th>
                      <th className="px-3 py-2 font-medium">Status</th>
                      <th className="px-3 py-2 font-medium">Network</th>
                      <th className="px-3 py-2 font-medium">Price</th>
                      <th className="px-3 py-2 font-medium">Last indexed</th>
                      <th className="px-3 py-2 font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {resources.map((resource) => (
                      <ResourceRow
                        duplicateHref={`/seller/new-resource?duplicateId=${resource.id}`}
                        editable={demo && canMutate}
                        key={resource.id}
                        onDisable={() => openDialog("disable", resource)}
                        onRestore={() => openDialog("restore", resource)}
                        onSelect={() => toggleSelectResource(resource.id)}
                        pending={pendingId === resource.id || pendingId === "bulk"}
                        resource={resource}
                        restoreBlocked={ineligibleIds.has(resource.id)}
                        selected={selectedIds.has(resource.id)}
                      />
                    ))}
                  </tbody>
                </table>
              </CardBody>
            </Card>
          )
        ) : null}
      </div>

      {dialog !== null ? (
        <div
          aria-label={
            dialog.action === "disable" ? "Confirm resource disable" : "Confirm resource restore"
          }
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/40 p-4 sm:items-center"
          role="dialog"
        >
          <Card className="w-full max-w-lg">
            <CardHeader>
              <h2 className="text-lg font-semibold text-slate-950">
                {dialog.action === "disable" ? "Remove from discovery" : "Restore to discovery"}
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                {dialog.resource.name} · version {dialog.resource.updatedAt}
              </p>
            </CardHeader>
            <CardBody className="space-y-4">
              {dialog.action === "disable" ? (
                <>
                  <p className="text-sm text-slate-700">
                    Buyers will no longer discover this resource. Already issued payment
                    authorizations are not revoked by this change.
                  </p>
                  <label className="block space-y-1">
                    <span className="text-sm font-medium text-slate-700">Reason</span>
                    <textarea
                      className="min-h-20 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-100"
                      onChange={(event) => setReason(event.target.value)}
                      value={reason}
                    />
                  </label>
                </>
              ) : (
                <p className="text-sm text-slate-700">
                  Restoring makes an eligible inactive version discoverable again. The backend must
                  accept eligibility before the list changes.
                </p>
              )}

              <label className="flex items-start gap-2 text-sm text-slate-700">
                <input
                  checked={confirmed}
                  className="mt-1 h-4 w-4 rounded border-slate-300"
                  onChange={(event) => setConfirmed(event.target.checked)}
                  type="checkbox"
                />
                <span>
                  I understand this change applies to the current resource version and cannot be
                  undone by refreshing.
                </span>
              </label>

              {error !== null ? (
                <div
                  className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800"
                  role="alert"
                >
                  <p className="font-medium">{error.code}</p>
                  <p className="mt-1">{error.message}</p>
                </div>
              ) : null}

              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  disabled={pendingId !== null}
                  onClick={closeDialog}
                  type="button"
                  variant="secondary"
                >
                  Cancel
                </Button>
                <Button
                  disabled={
                    pendingId !== null ||
                    !confirmed ||
                    (dialog.action === "disable" && reason.trim().length === 0)
                  }
                  onClick={() => void submitMutation()}
                  type="button"
                  variant={dialog.action === "disable" ? "danger" : "primary"}
                >
                  {pendingId !== null
                    ? "Submitting"
                    : dialog.action === "disable"
                      ? "Disable discovery"
                      : "Restore resource"}
                </Button>
              </div>
            </CardBody>
          </Card>
        </div>
      ) : null}

      {bulkDialog !== null ? (
        <div
          aria-label="Confirm bulk resource status change"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/40 p-4 sm:items-center"
          role="dialog"
        >
          <Card className="w-full max-w-lg">
            <CardHeader>
              <h2 className="text-lg font-semibold text-slate-950">
                Review bulk status change ({selectedIds.size} items)
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Target state: <span className="font-medium uppercase">{bulkDialog}</span>
              </p>
            </CardHeader>
            <CardBody className="space-y-4">
              <p className="text-sm text-slate-700">
                You are about to update {selectedIds.size} owned resource(s) to status <span className="font-medium">{bulkDialog}</span>. Ownership is verified per item before submission.
              </p>
              <div className="max-h-40 overflow-y-auto rounded-md border border-slate-200 p-2 text-xs">
                {Array.from(selectedIds).map((id) => {
                  const res = resources.find((r) => r.id === id);
                  return (
                    <div key={id} className="flex items-center justify-between py-1 border-b border-slate-100 last:border-0">
                      <span className="font-medium text-slate-900">{res?.name ?? id}</span>
                      <span className="text-slate-500">{res?.sellerId === sellerId ? "Eligible" : "Ineligible"}</span>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  disabled={pendingId !== null}
                  onClick={() => setBulkDialog(null)}
                  type="button"
                  variant="secondary"
                >
                  Cancel
                </Button>
                <Button
                  disabled={pendingId !== null}
                  onClick={() => void submitBulkMutation(bulkDialog)}
                  type="button"
                  variant={bulkDialog === "inactive" ? "danger" : "primary"}
                >
                  {pendingId !== null ? "Submitting batch..." : `Confirm batch ${bulkDialog}`}
                </Button>
              </div>
            </CardBody>
          </Card>
        </div>
      ) : null}
    </>
  );
}

function ResourceRow({
  duplicateHref,
  editable,
  onDisable,
  onRestore,
  onSelect,
  pending,
  resource,
  restoreBlocked,
  selected
}: {
  duplicateHref: string;
  editable: boolean;
  onDisable: () => void;
  onRestore: () => void;
  onSelect: () => void;
  pending: boolean;
  resource: Resource;
  restoreBlocked: boolean;
  selected: boolean;
}) {
  const inactive = resource.status === "inactive";

  return (
    <tr className="align-top">
      {editable ? (
        <td className="px-3 py-3">
          <button
            aria-label={`Select ${resource.name}`}
            className="flex h-5 w-5 items-center justify-center rounded border border-slate-300 bg-white text-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-100"
            onClick={onSelect}
            type="button"
          >
            {selected ? (
              <CheckSquare aria-hidden="true" className="h-4 w-4 text-teal-700" />
            ) : (
              <Square aria-hidden="true" className="h-4 w-4 text-slate-400" />
            )}
          </button>
        </td>
      ) : null}
      <td className="px-3 py-3">
        <div className="max-w-xs">
          <p className="font-medium text-slate-950">{resource.name}</p>
          <p className="mt-1 break-all text-xs text-slate-500">{resource.routeTemplate}</p>
        </div>
      </td>
      <td className="px-3 py-3">
        <Badge tone={statusTone(resource.status)}>{resource.status}</Badge>
      </td>
      <td className="px-3 py-3 text-slate-700">{resource.network}</td>
      <td className="px-3 py-3 text-slate-700">
        <span className="block">{formatPaymentAmount(resource.amount, resource.assetCode)}</span>
        <span className="block break-all text-xs text-slate-500">
          {shortHash(resource.assetIssuer)}
        </span>
      </td>
      <td className="px-3 py-3 text-slate-700">
        {new Intl.DateTimeFormat("en", {
          dateStyle: "medium",
          timeStyle: "short"
        }).format(new Date(resource.updatedAt))}
      </td>
      <td className="px-3 py-3">
        <div className="flex flex-wrap gap-2">
          <Link
            aria-label={`View ${resource.name}`}
            className="inline-flex min-h-9 items-center justify-center rounded-md border border-slate-300 bg-white px-2 text-slate-700 hover:bg-slate-50"
            href={`/resources/${resource.id}`}
            title="View resource"
          >
            <Eye aria-hidden="true" className="h-4 w-4" />
          </Link>
          {editable ? (
            <>
            <Link
                aria-label={`Duplicate ${resource.name}`}
                className="inline-flex min-h-9 items-center justify-center rounded-md border border-slate-300 bg-white px-2 text-slate-700 hover:bg-slate-50"
                href={duplicateHref}
                title="Duplicate resource"
              >
                <Copy aria-hidden="true" className="h-4 w-4" />
              </Link>
              <Link
              aria-label={`Edit ${resource.name}`}
              className="inline-flex min-h-9 items-center justify-center rounded-md border border-slate-300 bg-white px-2 text-slate-700 hover:bg-slate-50"
              href={`/seller/new-resource?resourceId=${resource.id}`}
              title="Edit resource"
            >
              <Pencil aria-hidden="true" className="h-4 w-4" />
            </Link>
            </>
          ) : null}
          {editable &&
            (inactive ? (
              <Button
                aria-label={`Restore ${resource.name}`}
                className="min-h-9 px-2"
                disabled={pending || restoreBlocked}
                onClick={onRestore}
                title={
                  restoreBlocked
                    ? "The backend rejected restore eligibility for this resource"
                    : "Restore resource"
                }
                type="button"
                variant="secondary"
              >
                <RotateCcw aria-hidden="true" className="h-4 w-4" />
              </Button>
            ) : (
              <Button
                aria-label={`Disable ${resource.name}`}
                className="min-h-9 px-2"
                disabled={pending}
                onClick={onDisable}
                title="Disable resource"
                type="button"
                variant="danger"
              >
                <Ban aria-hidden="true" className="h-4 w-4" />
              </Button>
            ))}
        </div>
      </td>
    </tr>
  );
}

function statusTone(status: ResourceStatus) {
  if (status === "active") {
    return "success";
  }

  if (status === "draft") {
    return "warning";
  }

  return "neutral";
}
