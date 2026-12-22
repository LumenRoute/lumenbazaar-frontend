import { decodePaymentRequiredHeader } from "@x402/core/http";
import { PaymentRequiredV2Schema } from "@x402/core/schemas";

import type { NetworkId } from "@/config/networks";
import {
  paymentRequiredV2Schema,
  type ExactPaymentRequirements,
  type PaymentRequiredV2,
  type Resource,
  type SupportedPaymentSchemes
} from "@/services/api/schemas";

export const paymentRequiredHeader = "PAYMENT-REQUIRED";

export type ChallengeErrorCode =
  | "CHALLENGE_CHANGED"
  | "CHALLENGE_EXPIRED"
  | "CHALLENGE_MALFORMED"
  | "CHALLENGE_MISMATCH"
  | "CHALLENGE_MISSING"
  | "CHALLENGE_NOT_REQUIRED"
  | "CHALLENGE_REQUEST_FAILED"
  | "CHALLENGE_UNSUPPORTED";

export class ChallengeError extends Error {
  readonly code: ChallengeErrorCode;

  constructor(code: ChallengeErrorCode, message: string) {
    super(message);
    this.name = "ChallengeError";
    this.code = code;
  }
}

/**
 * The authorization-relevant terms of a challenge: what a signed payment
 * commits to. A retry whose terms differ from the ones last shown to the user
 * must be confirmed again before it can be authorized.
 */
export type ChallengeTerms = {
  amount: string;
  asset: string;
  network: string;
  payTo: string;
  resourceUrl: string;
};

export type ChallengeTermField = keyof ChallengeTerms;

const challengeTermFields: ReadonlyArray<ChallengeTermField> = [
  "network",
  "asset",
  "amount",
  "payTo",
  "resourceUrl"
];

export const challengeTermLabels: Record<ChallengeTermField, string> = {
  amount: "Atomic amount",
  asset: "Asset contract",
  network: "Network",
  payTo: "Pay-to address",
  resourceUrl: "Resource"
};

export type ChallengeTermChange = {
  field: ChallengeTermField;
  label: string;
  next: string;
  previous: string;
};

/**
 * Raised when a retried challenge changes authorization-relevant terms. It
 * carries the fresh, fully validated challenge and every changed field, so a
 * view can ask for renewed confirmation instead of reusing the old terms.
 */
export class ChallengeTermsChangedError extends ChallengeError {
  readonly challenge: ValidatedPaymentChallenge;
  readonly changes: ReadonlyArray<ChallengeTermChange>;

  constructor(challenge: ValidatedPaymentChallenge, changes: ReadonlyArray<ChallengeTermChange>) {
    super(
      "CHALLENGE_CHANGED",
      `The resource changed its payment terms (${changes
        .map((change) => change.label)
        .join(", ")}). Review and confirm the new terms before continuing.`
    );
    this.name = "ChallengeTermsChangedError";
    this.challenge = challenge;
    this.changes = changes;
  }
}

/** Extracts the authorization-relevant terms from a validated challenge. */
export function challengeTerms(challenge: ValidatedPaymentChallenge): ChallengeTerms {
  return {
    amount: challenge.requirement.amount,
    asset: challenge.requirement.asset,
    network: challenge.requirement.network,
    payTo: challenge.requirement.payTo,
    resourceUrl: canonicalUrl(challenge.challenge.resource.url)
  };
}

/**
 * Stable fingerprint of the authorization-relevant terms. Fields are written
 * in a fixed order, so key order, `accepts` order, `extra`, and `extensions`
 * in the received challenge cannot change it.
 */
export function challengeTermsFingerprint(terms: ChallengeTerms): string {
  return JSON.stringify(challengeTermFields.map((field) => [field, terms[field]]));
}

/** Lists every authorization-relevant field that differs, in display order. */
export function diffChallengeTerms(
  previous: ChallengeTerms,
  next: ChallengeTerms
): ChallengeTermChange[] {
  return challengeTermFields
    .filter((field) => previous[field] !== next[field])
    .map((field) => ({
      field,
      label: challengeTermLabels[field],
      next: next[field],
      previous: previous[field]
    }));
}

export type PreservedPaidRequest = {
  body?: string;
  headers: ReadonlyArray<readonly [string, string]>;
  method: "GET" | "POST";
  url: string;
};

export type ExpectedChallengeTerms = {
  amount: string;
  asset: string;
  network: NetworkId;
  payTo: string;
  resourceUrl: string;
};

export type ResourcePriceSnapshot = {
  amount: string;
  asset: string;
  assetCode?: string;
  assetIssuer?: string;
};

export type PriceRevisionComparison = {
  changed: boolean;
  oldAmount: string;
  newAmount: string;
  oldAsset: string;
  newAsset: string;
  oldAssetCode?: string;
  newAssetCode?: string;
};

export type ValidatedPaymentChallenge = {
  challenge: PaymentRequiredV2;
  expiresAt: number;
  fingerprint: string;
  receivedAt: number;
  request: PreservedPaidRequest;
  requirement: ExactPaymentRequirements;
};

export function compareResourcePriceSnapshot(
  snapshot: ResourcePriceSnapshot,
  challenge: ValidatedPaymentChallenge
): PriceRevisionComparison {
  const oldAmount = snapshot.amount;
  const newAmount = challenge.requirement.amount;
  const oldAsset = snapshot.asset;
  const newAsset = challenge.requirement.asset;

  return {
    changed: oldAmount !== newAmount || oldAsset !== newAsset,
    oldAmount,
    newAmount,
    oldAsset,
    newAsset,
    oldAssetCode: snapshot.assetCode,
    newAssetCode: challenge.requirement.extra?.assetCode ?? snapshot.assetCode
  };
}

type RequestChallengeOptions = {
  fetchImpl?: typeof fetch;
  now?: () => number;
  previousFingerprint?: string;
  /**
   * Terms last shown to the user. When the fresh challenge changes any of
   * them, `ChallengeTermsChangedError` is thrown with the changed fields.
   */
  previousTerms?: ChallengeTerms;
};

export async function requestPaymentChallenge(
  request: PreservedPaidRequest,
  expected: ExpectedChallengeTerms,
  options: RequestChallengeOptions = {}
): Promise<ValidatedPaymentChallenge> {
  const preservedRequest = preserveUnpaidRequest(request);
  if (preservedRequest.url !== canonicalUrl(expected.resourceUrl)) {
    throw new ChallengeError(
      "CHALLENGE_MISMATCH",
      "The requested URL does not match the selected catalog resource."
    );
  }
  const fetchImpl = options.fetchImpl ?? fetch;
  let response: Response;

  try {
    response = await fetchImpl(preservedRequest.url, {
      body: preservedRequest.body,
      cache: "no-store",
      credentials: "omit",
      headers: Object.fromEntries(preservedRequest.headers),
      method: preservedRequest.method,
      redirect: "error"
    });
  } catch {
    throw new ChallengeError(
      "CHALLENGE_REQUEST_FAILED",
      "The paid resource could not be reached. No payment was authorized."
    );
  }

  const receivedAt = (options.now ?? Date.now)();
  if (response.status !== 402) {
    throw new ChallengeError(
      response.ok ? "CHALLENGE_NOT_REQUIRED" : "CHALLENGE_REQUEST_FAILED",
      response.ok
        ? "The resource did not request payment."
        : `The resource returned HTTP ${response.status} instead of a payment challenge.`
    );
  }

  const encoded = response.headers.get(paymentRequiredHeader);
  if (encoded === null || encoded.trim().length === 0) {
    throw new ChallengeError(
      "CHALLENGE_MISSING",
      "The resource returned HTTP 402 without a PAYMENT-REQUIRED header."
    );
  }

  const challenge = decodeChallenge(encoded);
  const requirement = selectExactRequirement(challenge, expected.network);
  validateCriticalTerms(challenge, requirement, expected);

  const fingerprint = challengeFingerprint(challenge.resource.url, requirement);
  if (options.previousFingerprint !== undefined && options.previousFingerprint !== fingerprint) {
    throw new ChallengeError(
      "CHALLENGE_CHANGED",
      "The resource changed its payment terms. Review a fresh challenge before continuing."
    );
  }

  const validated = {
    challenge,
    expiresAt: receivedAt + requirement.maxTimeoutSeconds * 1_000,
    fingerprint,
    receivedAt,
    request: preservedRequest,
    requirement
  };
  assertChallengeFresh(validated, receivedAt);

  if (options.previousTerms !== undefined) {
    const changes = diffChallengeTerms(options.previousTerms, challengeTerms(validated));
    if (changes.length > 0) throw new ChallengeTermsChangedError(validated, changes);
  }
  return validated;
}

export function expectedTermsForResource(
  resource: Resource,
  supported: SupportedPaymentSchemes,
  selectedNetwork: NetworkId
): ExpectedChallengeTerms {
  if (resource.network !== selectedNetwork) {
    throw new ChallengeError(
      "CHALLENGE_MISMATCH",
      `The resource network does not match the selected network ${selectedNetwork}.`
    );
  }

  const kind = supported.kinds.find(
    (candidate) =>
      candidate.x402Version === 2 &&
      candidate.scheme === "exact" &&
      candidate.network === selectedNetwork
  );
  const asset = kind?.extra?.assets?.find(
    (candidate) =>
      candidate.code === resource.assetCode && candidate.issuer === resource.assetIssuer
  );

  if (asset?.contractId === undefined) {
    throw new ChallengeError(
      "CHALLENGE_UNSUPPORTED",
      "The backend does not advertise this resource asset for x402 v2 exact payments."
    );
  }

  return {
    amount: toAtomicAmount(resource.amount, asset.decimals),
    asset: asset.contractId,
    network: selectedNetwork,
    payTo: resource.payTo,
    resourceUrl: resource.url
  };
}

export function assertChallengeFresh(
  challenge: Pick<ValidatedPaymentChallenge, "expiresAt">,
  now = Date.now()
) {
  if (now >= challenge.expiresAt) {
    throw new ChallengeError(
      "CHALLENGE_EXPIRED",
      "The payment challenge expired. Request fresh terms before continuing."
    );
  }
}

export function isChallengeExpired(
  challenge: Pick<ValidatedPaymentChallenge, "expiresAt">,
  now = Date.now()
) {
  return now >= challenge.expiresAt;
}

/**
 * Returns the whole seconds remaining until the challenge expires, clamped to zero.
 * Pass a synthetic `now` for testable clock injection.
 */
export function challengeSecondsRemaining(
  challenge: Pick<ValidatedPaymentChallenge, "expiresAt">,
  now = Date.now()
): number {
  return Math.max(0, Math.ceil((challenge.expiresAt - now) / 1_000));
}

/**
 * Placeholder substituted for anything that resembles signed or secret material
 * when free-form text must still be rendered (for example paid response bodies).
 */
export const redactedChallengeValue = "[redacted]";

export type ChallengeDetailFieldId =
  | "network"
  | "amount"
  | "asset"
  | "payTo"
  | "resourceUrl"
  | "authorizationWindow"
  | "expiresAt"
  | "challengeId";

/**
 * One reviewed challenge term that is safe to display and copy.
 * Values are always plain scalars derived from the validated challenge,
 * never serialized challenge, authorization, or header data.
 */
export type ChallengeDetailField = {
  id: ChallengeDetailFieldId;
  label: string;
  value: string;
};

// Non-global on purpose: `.test` stays stateless. Redaction rebuilds global regexes.
const secretMaterialPatterns: ReadonlyArray<RegExp> = [
  /\bpayment-signature\b/i,
  /\bsigned-auth-entry\b/i,
  /\bauthorization\s*[:=]/i,
  /\b(?:token|tokens|secret|api[_-]?key|credential|credentials)\s*[:=]/i,
  /"?x-[a-z0-9-]*(?:signature|token|secret)[a-z0-9-]*"?\s*[:=]/i,
  /-----begin [a-z ]*private key-----/i,
  /\bbearer\s+[a-z0-9._~+/=-]+/i,
  /\bsk-[a-z0-9]{8,}\b/i
];

/**
 * Fail-closed guard for anything heading to the clipboard. Throws when the text
 * resembles signed authorization data, tokens, credentials, or internal headers.
 */
export function assertNoSecretMaterial(text: string): void {
  if (secretMaterialPatterns.some((pattern) => pattern.test(text))) {
    throw new ChallengeError(
      "CHALLENGE_MALFORMED",
      "Challenge details were refused because they may contain signed or secret material."
    );
  }
}

/** Replaces secret-looking fragments in free-form text with the redaction placeholder. */
export function redactSecretMaterial(text: string): string {
  return secretMaterialPatterns.reduce(
    (redacted, pattern) =>
      redacted.replace(new RegExp(pattern.source, "gi"), redactedChallengeValue),
    text
  );
}

/**
 * Builds the exact challenge fields exposed for review and support: network,
 * asset, amount, pay-to address, resource URL, authorization window, expiry,
 * and the challenge identifier (the validated terms fingerprint).
 *
 * The list is an allow-list. Challenge `extensions`, requirement `extra`, the
 * preserved request headers, and any signed authorization data are never read,
 * so they cannot reach the DOM or the clipboard through this path. Every value
 * is also screened by `assertNoSecretMaterial`, which fails closed.
 */
export function challengeDetailFields(
  challenge: ValidatedPaymentChallenge
): ChallengeDetailField[] {
  const fields = [
    { id: "network", label: "Network", value: challenge.requirement.network },
    { id: "amount", label: "Atomic amount", value: challenge.requirement.amount },
    { id: "asset", label: "Asset contract", value: challenge.requirement.asset },
    { id: "payTo", label: "Pay-to address", value: challenge.requirement.payTo },
    { id: "resourceUrl", label: "Resource", value: challenge.challenge.resource.url },
    {
      id: "authorizationWindow",
      label: "Authorization window (seconds)",
      value: String(challenge.requirement.maxTimeoutSeconds)
    },
    {
      id: "expiresAt",
      label: "Expiry (UTC)",
      value: new Date(challenge.expiresAt).toISOString()
    },
    { id: "challengeId", label: "Challenge identifier", value: challenge.fingerprint }
  ] satisfies ChallengeDetailField[];

  for (const field of fields) {
    assertNoSecretMaterial(`${field.label}: ${field.value}`);
  }
  return fields;
}

/**
 * Support-ready, plain-text summary of the reviewed challenge fields only.
 * Safe to paste into a support ticket: it contains no signed payload, token,
 * internal header, or serialized challenge/authorization object.
 */
export function challengeSupportSummary(challenge: ValidatedPaymentChallenge): string {
  const summary = challengeDetailFields(challenge)
    .map((field) => `${field.label}: ${field.value}`)
    .join("\n");
  assertNoSecretMaterial(summary);
  return summary;
}

function decodeChallenge(encoded: string): PaymentRequiredV2 {
  try {
    const decoded = decodePaymentRequiredHeader(encoded);
    const official = PaymentRequiredV2Schema.parse(decoded);
    const exactAccepts = official.accepts.filter((requirement) => requirement.scheme === "exact");
    if (exactAccepts.length === 0) {
      throw new ChallengeError(
        "CHALLENGE_UNSUPPORTED",
        "The resource does not offer an x402 v2 exact payment option."
      );
    }
    return paymentRequiredV2Schema.parse({ ...official, accepts: exactAccepts });
  } catch (error) {
    if (error instanceof ChallengeError) throw error;
    throw new ChallengeError(
      "CHALLENGE_MALFORMED",
      "The PAYMENT-REQUIRED header is not a valid official x402 v2 challenge."
    );
  }
}

function selectExactRequirement(challenge: PaymentRequiredV2, network: NetworkId) {
  const exact = challenge.accepts.find(
    (requirement) => requirement.scheme === "exact" && requirement.network === network
  );
  if (exact !== undefined) return exact;

  throw new ChallengeError(
    "CHALLENGE_UNSUPPORTED",
    `The resource does not offer x402 v2 exact payment on ${network}.`
  );
}

function validateCriticalTerms(
  challenge: PaymentRequiredV2,
  requirement: ExactPaymentRequirements,
  expected: ExpectedChallengeTerms
) {
  const mismatches: string[] = [];
  if (requirement.network !== expected.network) mismatches.push("network");
  if (requirement.asset !== expected.asset) mismatches.push("asset");
  if (requirement.amount !== expected.amount) mismatches.push("amount");
  if (requirement.payTo !== expected.payTo) mismatches.push("recipient");
  if (canonicalUrl(challenge.resource.url) !== canonicalUrl(expected.resourceUrl)) {
    mismatches.push("resource");
  }

  if (mismatches.length > 0) {
    throw new ChallengeError(
      "CHALLENGE_MISMATCH",
      `The challenge does not match the catalog for: ${mismatches.join(", ")}.`
    );
  }
}

function preserveUnpaidRequest(request: PreservedPaidRequest): PreservedPaidRequest {
  const url = canonicalUrl(request.url);
  const headers = new Headers(request.headers.map(([name, value]) => [name, value]));
  if (headers.has("PAYMENT-SIGNATURE")) {
    throw new ChallengeError(
      "CHALLENGE_REQUEST_FAILED",
      "A challenge request must not include a payment signature."
    );
  }

  return {
    ...(request.body === undefined ? {} : { body: request.body }),
    headers: [...headers.entries()].map(([name, value]) => [name, value] as const),
    method: request.method,
    url
  };
}

function challengeFingerprint(resourceUrl: string, requirement: ExactPaymentRequirements) {
  return JSON.stringify({
    amount: requirement.amount,
    asset: requirement.asset,
    maxTimeoutSeconds: requirement.maxTimeoutSeconds,
    network: requirement.network,
    payTo: requirement.payTo,
    resourceUrl: canonicalUrl(resourceUrl),
    scheme: requirement.scheme
  });
}

function canonicalUrl(value: string) {
  try {
    return new URL(value).toString();
  } catch {
    throw new ChallengeError("CHALLENGE_MALFORMED", "The paid resource URL is invalid.");
  }
}

function toAtomicAmount(value: string, decimals: number) {
  if (!Number.isInteger(decimals) || decimals < 0 || !/^\d+(?:\.\d+)?$/.test(value)) {
    throw new ChallengeError("CHALLENGE_UNSUPPORTED", "The catalog amount cannot be validated.");
  }

  const [whole = "0", fraction = ""] = value.split(".");
  const discarded = fraction.slice(decimals);
  if (/[^0]/.test(discarded)) {
    throw new ChallengeError(
      "CHALLENGE_UNSUPPORTED",
      "The catalog amount exceeds the supported asset precision."
    );
  }

  const atomic = `${whole}${fraction.slice(0, decimals).padEnd(decimals, "0")}`.replace(/^0+/, "");
  if (atomic.length === 0) {
    throw new ChallengeError("CHALLENGE_UNSUPPORTED", "The catalog amount must be positive.");
  }
  return atomic;
}
