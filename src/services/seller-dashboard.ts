import { demoReceipts, demoResources, demoSellers, findDemoSeller } from "@/fixtures/lumenbazaar";
import { sumDecimalAmounts } from "@/lib/amount-formatter";
import type { NetworkId } from "@/config/networks";
import type { EndpointTlsCertificate, Receipt, Resource, Seller } from "@/services/api/schemas";
import type { RuntimeEnvironment } from "@/config/runtime";
import { paymentActivityStatus, type PaymentActivity } from "@/services/payments";
import { currentRuntimeMode, requireDemoMode } from "@/services/runtime-mode";

export type CertificateExpiryStatus = "healthy" | "expiring_soon" | "expired" | "unknown";

export type EndpointCertificateInfo = {
  domain: string;
  expiresAt: string | null;
  status: CertificateExpiryStatus;
  daysRemaining: number | null;
};

export type SellerDashboardSnapshot = {
  identityStatus: "connected" | "missing";
  recentPayments: Receipt[];
  resourceCount: number;
  resources: Resource[];
  seller: Seller;
  verificationStatus: "verified" | "unverified";
  certificateInfo?: EndpointCertificateInfo;
};

export function loadSellerDashboard(
  sellerId: string = demoSellers[0]?.id ?? "seller_atlas_weather",
  mode: RuntimeEnvironment = currentRuntimeMode()
): SellerDashboardSnapshot {
  requireDemoMode(mode);
  const seller = findDemoSeller(sellerId) ?? demoSellers[0];

  if (seller === undefined) {
    throw new Error("SELLER_NOT_FOUND");
  }

  const resources = demoResources.filter((resource) => resource.sellerId === seller.id);
  const recentPayments = demoReceipts.filter((receipt) => receipt.sellerId === seller.id);

  const expiresAt = seller.domainVerifiedAt !== null ? "2026-11-07T12:00:00.000Z" : null;
  const certificateInfo: EndpointCertificateInfo = {
    domain: seller.domain,
    expiresAt,
    status: "healthy",
    daysRemaining: 30
  };

  return {
    identityStatus: seller.walletAddress.length > 0 ? "connected" : "missing",
    recentPayments,
    resourceCount: resources.length,
    resources,
    seller,
    verificationStatus: seller.domainVerifiedAt === null ? "unverified" : "verified",
    certificateInfo
  };
}

export function loadSellerEndpointTlsHealth(_sellerId?: string): EndpointTlsCertificate {
  return {
    checkedAt: new Date().toISOString(),
    hostnameMatch: true,
    issuerSummary: "Let's Encrypt Authority X3",
    status: "valid",
    validTo: new Date(Date.now() + 90 * 86400 * 1000).toISOString()
  };
}

/**
 * Canonical identity of an asset. Symbol alone is never enough: the same code
 * can be issued by different issuers, or live on a different network.
 */
export type SellerEarningsAsset = {
  assetCode: string;
  assetIssuer: string;
  network: NetworkId;
};

export type SellerEarningsGroup = SellerEarningsAsset & {
  /** Sum of settled amounts, or null when any settled amount is unparseable. */
  settledTotal: string | null;
  settledCount: number;
  pendingCount: number;
  failedCount: number;
  /** True when at least one amount in this group could not be aggregated. */
  amountUnavailable: boolean;
};

export type SellerEarningsSummary = {
  /** Oldest included attempt timestamp, or null when there is no activity. */
  from: string | null;
  /** Newest included attempt timestamp, or null when there is no activity. */
  to: string | null;
  groups: SellerEarningsGroup[];
  /** True when no group could be fully aggregated. */
  unavailable: boolean;
};

/**
 * Aggregates settlement totals by canonical asset and reports the time window
 * the totals cover. Amounts are summed as decimal strings with BigInt
 * arithmetic, so zero values and very large values stay exact.
 *
 * Pending and failed attempts are counted but never added to the settled
 * total, and an unparseable amount marks the affected group as unavailable
 * instead of being silently dropped.
 */
export function summarizeSellerEarnings(
  activity: readonly PaymentActivity[]
): SellerEarningsSummary {
  const groups = new Map<string, SellerEarningsGroup & { amounts: string[]; invalid: boolean }>();
  let from: string | null = null;
  let to: string | null = null;

  for (const item of activity) {
    const attempt = item.attempt;
    const key = `${attempt.network}|${attempt.assetCode}|${attempt.assetIssuer}`;
    const group =
      groups.get(key) ??
      ({
        amountUnavailable: false,
        amounts: [],
        assetCode: attempt.assetCode,
        assetIssuer: attempt.assetIssuer,
        failedCount: 0,
        invalid: false,
        network: attempt.network,
        pendingCount: 0,
        settledCount: 0,
        settledTotal: "0"
      } satisfies SellerEarningsGroup & { amounts: string[]; invalid: boolean });

    const status = paymentActivityStatus(item);

    if (status === "settled") {
      group.settledCount += 1;
      group.amounts.push(attempt.amount);
      try {
        sumDecimalAmounts([attempt.amount]);
      } catch {
        group.invalid = true;
      }
    } else if (status === "failed") {
      group.failedCount += 1;
    } else {
      group.pendingCount += 1;
    }

    if (from === null || attempt.createdAt < from) {
      from = attempt.createdAt;
    }
    if (to === null || attempt.createdAt > to) {
      to = attempt.createdAt;
    }

    groups.set(key, group);
  }

  const summaries = [...groups.values()].map(({ amounts, invalid, ...group }) => ({
    ...group,
    amountUnavailable: invalid,
    settledTotal: invalid ? null : sumDecimalAmounts(amounts)
  }));

  return {
    from,
    groups: summaries.sort((left, right) =>
      `${left.network}|${left.assetCode}|${left.assetIssuer}`.localeCompare(
        `${right.network}|${right.assetCode}|${right.assetIssuer}`
      )
    ),
    to,
    unavailable: summaries.length > 0 && summaries.every((group) => group.amountUnavailable)
  };
}

export type OptimisticMutationFailure = {
  actionId: string;
  code: string;
  message: string;
  retryable: boolean;
};

export type OptimisticMutationOutcome<T> = {
  state: T;
  status: "success" | "rolled_back" | "refetched";
  error?: OptimisticMutationFailure;
};

type OptimisticMutationRequest<T> = {
  actionId: string;
  optimisticState: T;
  mutate: () => Promise<T | void>;
  refetch: () => Promise<T>;
  onState?: (state: T) => void;
};

/**
 * Returns true when a failure is a stable rejection whose prior server state
 * is still provable, so the optimistic update can roll back deterministically.
 * Network, timeout, server, and version-conflict failures require a refetch.
 */
export function canRollbackOptimisticMutation(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const status = (error as { status?: unknown }).status;
  return typeof status === "number" && [400, 401, 403, 404, 422].includes(status);
}

function describeOptimisticFailure(actionId: string, error: unknown): OptimisticMutationFailure {
  const record =
    typeof error === "object" && error !== null ? (error as Record<string, unknown>) : {};
  const code =
    typeof record.code === "string"
      ? record.code
      : typeof record.status === "number"
        ? `HTTP_${record.status}`
        : "MUTATION_FAILED";
  const message =
    typeof record.message === "string" && record.message.length > 0
      ? record.message
      : "The seller update could not be saved.";
  return {
    actionId,
    code,
    message,
    retryable: typeof record.status !== "number" || record.status >= 500
  };
}

/**
 * Applies optimistic seller mutations (publish, edit, disable, verification)
 * with deterministic rollback. A later mutation prevents an older failure from
 * restoring an unrelated stale state; the store then refetches authoritative
 * server state instead. Errors stay bound to the action that caused them.
 */
export function createOptimisticSellerMutations<T>(initialState: T) {
  let state = initialState;
  let sequence = 0;
  let latestApplied = 0;

  return {
    getState: () => state,
    async run(request: OptimisticMutationRequest<T>): Promise<OptimisticMutationOutcome<T>> {
      const id = ++sequence;
      const previous = state;
      latestApplied = id;
      state = request.optimisticState;
      request.onState?.(state);

      try {
        const confirmed = await request.mutate();
        if (confirmed !== undefined) {
          state = confirmed;
          request.onState?.(state);
        }
        return { state, status: "success" };
      } catch (error) {
        const failure = describeOptimisticFailure(request.actionId, error);
        if (latestApplied === id && canRollbackOptimisticMutation(error)) {
          state = previous;
          request.onState?.(state);
          return { error: failure, state, status: "rolled_back" };
        }

        // A newer mutation changed state or the prior state cannot be proven.
        // Refetch instead of restoring an older unrelated snapshot.
        try {
          state = await request.refetch();
          request.onState?.(state);
        } catch {
          // Keep the current state if refetch also fails; the error remains
          // associated with the attempted action.
        }
        return { error: failure, state, status: "refetched" };
      }
    }
  };
}
