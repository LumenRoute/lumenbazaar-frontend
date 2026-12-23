import { type z } from "zod";

import { loadRuntimeConfig, type RuntimeEnvironment } from "@/config/runtime";
import type { NetworkId } from "@/config/networks";

import {
  apiFailureSchema,
  capabilityDocumentSchema,
  conformanceRunSchema,
  conformanceRunsSchema,
  createResourceInputSchema,
  createSellerInputSchema,
  endpointReachabilityResultSchema,
  healthSchema,
  listResourcesQuerySchema,
  networksSchema,
  paymentPayloadSchema,
  paymentVerificationSchema,
  reachabilityProbeInputSchema,
  readinessSchema,
  receiptSchema,
  resourceSchema,
  resourceUnpublishImpactSchema,
  resourcesPageSchema,
  resourceValidationResultSchema,
  searchResourcesQuerySchema,
  searchResultSchema,
  sellerSchema,
  settlementSchema,
  settlementRequestSchema,
  supportedSchema,
  verifyDomainResultSchema,
  versionSchema,
  type ApiFailure,
  type ConformanceRun,
  type CreateResourceInput,
  type CreateSellerInput,
  type EndpointReachabilityResult,
  type ListResourcesQuery,
  type PaymentPayload,
  type PaymentVerification,
  type ReachabilityProbeInput,
  type Readiness,
  type Receipt,
  type Resource,
  type ResourceUnpublishImpact,
  type ResourcesPage,
  type ResourceValidationResult,
  type SearchResourcesQuery,
  type SearchResult,
  type Seller,
  type Settlement,
  type SettlementRequest,
  type VerifyDomainResult
} from "./schemas";
import {
  readBoundedJson,
  RESPONSE_BYTE_BUDGETS,
  ResponseTooLargeError,
  type ApiOperation
} from "./response-budget";

type ApiClientOptions = {
  baseUrl?: string;
  expectedNetwork?: NetworkId;
  fetchImpl?: typeof fetch;
  mode?: RuntimeEnvironment;
  validateCompatibility?: boolean;
};

type RequestOptions<TSchema extends z.ZodType> = {
  body?: unknown;
  /** Names the call in size-limit diagnostics and selects its byte budget. */
  operation: ApiOperation;
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  query?: Record<string, string | number | boolean | null | undefined>;
  requiresCompatibility?: boolean;
  schema: TSchema;
};

export const supportedBackendApiVersion = "0.1.0";

export class ApiClientError extends Error {
  readonly code: string;
  readonly details: Record<string, unknown> | undefined;
  readonly requestId: string | undefined;
  readonly status: number;
  readonly retryAfterMs: number | undefined;
  readonly retryDeadline: number | undefined;

  constructor({
    code,
    details,
    message,
    requestId,
    status,
    retryAfterMs,
    retryDeadline
  }: {
    code: string;
    details?: Record<string, unknown>;
    message: string;
    requestId?: string;
    status: number;
    retryAfterMs?: number;
    retryDeadline?: number;
  }) {
    super(message);
    this.name = "ApiClientError";
    this.code = code;
    this.details = details;
    this.requestId = requestId;
    this.status = status;
    this.retryAfterMs = retryAfterMs;
    this.retryDeadline = retryDeadline;
  }
}

export class LumenBazaarApiClient {
  private readonly baseUrl: string;
  private compatibility: Promise<BackendContract> | undefined;
  private readonly expectedNetwork: NetworkId;
  private readonly expectedSchemaRevision: string;
  private readonly fetchImpl: typeof fetch;
  private readonly mode: RuntimeEnvironment;
  private readonly validateCompatibility: boolean;

  constructor(options: ApiClientOptions = {}) {
    const config = loadRuntimeConfig();

    this.baseUrl = options.baseUrl ?? config.apiBaseUrl;
    this.expectedNetwork = options.expectedNetwork ?? config.defaultNetwork;
    this.expectedSchemaRevision = config.schemaRevision;
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
    this.mode = options.mode ?? config.environment;
    this.validateCompatibility = options.validateCompatibility ?? true;
  }

  getHealth() {
    return this.request("/health", {
      operation: "getHealth",
      requiresCompatibility: false,
      schema: healthSchema
    });
  }

  getVersion() {
    return this.request("/version", {
      operation: "getVersion",
      requiresCompatibility: false,
      schema: versionSchema
    });
  }

  getReadiness() {
    return this.request("/ready", {
      operation: "getReadiness",
      requiresCompatibility: false,
      schema: readinessSchema
    });
  }

  getNetworks() {
    return this.request("/v1/networks", { operation: "getNetworks", schema: networksSchema });
  }

  getSupported() {
    return this.request("/v1/supported", {
      operation: "getSupported",
      requiresCompatibility: false,
      schema: supportedSchema
    });
  }

  listResources(query: ListResourcesQuery = {}): Promise<ResourcesPage> {
    return this.request("/v1/resources", {
      operation: "listResources",
      query: listResourcesQuerySchema.parse(query),
      schema: resourcesPageSchema
    });
  }

  listSellerResources(
    sellerId: string,
    query: Omit<ListResourcesQuery, "sellerId"> = {}
  ): Promise<ResourcesPage> {
    return this.request(`/v1/sellers/${encodeURIComponent(sellerId)}/resources`, {
      operation: "listSellerResources",
      query: listResourcesQuerySchema.omit({ sellerId: true }).parse(query),
      schema: resourcesPageSchema
    });
  }

  searchResources(query: SearchResourcesQuery = {}): Promise<SearchResult> {
    return this.request("/v1/discovery/search", {
      operation: "searchResources",
      query: searchResourcesQuerySchema.parse(query),
      schema: searchResultSchema
    });
  }

  getResource(resourceId: string): Promise<Resource> {
    return this.request(`/v1/resources/${encodeURIComponent(resourceId)}`, {
      operation: "getResource",
      schema: resourceSchema
    });
  }

  getResourceUnpublishImpact(resourceId: string): Promise<ResourceUnpublishImpact> {
    return this.request(`/v1/resources/${encodeURIComponent(resourceId)}/unpublish-impact`, {
      operation: "getResourceUnpublishImpact",
      schema: resourceUnpublishImpactSchema
    });
  }

  createSeller(input: CreateSellerInput): Promise<Seller> {
    return this.request("/v1/sellers", {
      operation: "createSeller",
      body: createSellerInputSchema.parse(input),
      method: "POST",
      schema: sellerSchema
    });
  }

  requestDomainChallenge(
    sellerId: string,
    method: VerifyDomainResult["method"] = "well-known"
  ): Promise<VerifyDomainResult> {
    return this.request(`/v1/sellers/${encodeURIComponent(sellerId)}/verify-domain`, {
      operation: "requestDomainChallenge",
      body: { method },
      method: "POST",
      schema: verifyDomainResultSchema
    });
  }

  submitDomainVerification(
    sellerId: string,
    evidence: string,
    method: VerifyDomainResult["method"] = "well-known"
  ): Promise<VerifyDomainResult> {
    return this.request(`/v1/sellers/${encodeURIComponent(sellerId)}/verify-domain`, {
      operation: "submitDomainVerification",
      body: { evidence, method },
      method: "POST",
      schema: verifyDomainResultSchema
    });
  }

  verifyPayment(payload: PaymentPayload): Promise<PaymentVerification> {
    return this.request("/v1/verify", {
      operation: "verifyPayment",
      body: paymentPayloadSchema.parse(payload),
      method: "POST",
      schema: paymentVerificationSchema
    });
  }

  settlePayment(payload: SettlementRequest): Promise<Settlement> {
    return this.request("/v1/settle", {
      operation: "settlePayment",
      body: settlementRequestSchema.parse(payload),
      method: "POST",
      schema: settlementSchema
    });
  }

  getReceipt(receiptId: string): Promise<Receipt> {
    return this.request(`/v1/receipts/${encodeURIComponent(receiptId)}`, {
      operation: "getReceipt",
      schema: receiptSchema
    });
  }

  getCapabilities() {
    return this.request("/v1/capabilities", {
      operation: "getCapabilities",
      requiresCompatibility: false,
      schema: capabilityDocumentSchema
    });
  }

  listConformanceRuns(
    query: {
      limit?: number;
      network?: ConformanceRun["network"];
      status?: ConformanceRun["status"];
    } = {}
  ): Promise<ConformanceRun[]> {
    return this.request("/v1/conformance/runs", {
      operation: "listConformanceRuns",
      query,
      schema: conformanceRunsSchema
    });
  }

  getLatestConformanceRun(): Promise<ConformanceRun> {
    return this.listConformanceRuns({ limit: 1 }).then((runs) => {
      const latest = runs[0];

      if (latest === undefined) {
        throw new ApiClientError({
          code: "RESOURCE_NOT_FOUND",
          message: "No conformance runs are available.",
          status: 404
        });
      }

      return conformanceRunSchema.parse(latest);
    });
  }

  validateResource(input: CreateResourceInput): Promise<ResourceValidationResult> {
    const parsed = createResourceInputSchema.parse(input);

    return this.request("/v1/discovery/validate", {
      operation: "validateResource",
      body: toDiscoveryMetadata(parsed),
      method: "POST",
      schema: resourceValidationResultSchema
    });
  }

  createResource(input: CreateResourceInput): Promise<Resource> {
    return this.request("/v1/resources", {
      operation: "createResource",
      body: createResourceInputSchema.parse(input),
      method: "POST",
      schema: resourceSchema
    });
  }

  /**
   * Asks the backend to run a safe reachability probe against a seller endpoint.
   * Only public target fields are sent; credentials, headers, and payment
   * payloads are never included.
   */
  checkResourceReachability(input: ReachabilityProbeInput): Promise<EndpointReachabilityResult> {
    return this.request("/v1/discovery/reachability-probe", {
      operation: "checkResourceReachability",
      body: reachabilityProbeInputSchema.parse(input),
      method: "POST",
      schema: endpointReachabilityResultSchema
    });
  }

  private async request<TSchema extends z.ZodType>(
    path: string,
    options: RequestOptions<TSchema>
  ): Promise<z.infer<TSchema>> {
    if (options.requiresCompatibility !== false && this.validateCompatibility) {
      await this.ensureCompatible();
    }

    const requestId = createRequestId();
    let response: Response;

    try {
      response = await this.fetchImpl(buildUrl(this.baseUrl, path, options.query), {
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "x-request-id": requestId
        },
        method: options.method ?? "GET"
      });
    } catch (error) {
      if (error instanceof ApiClientError) throw error;
      throw new ApiClientError({
        code: "BACKEND_UNAVAILABLE",
        message: "The LumenBazaar backend is unavailable.",
        status: 0
      });
    }

    if (!response.ok) {
      throw await parseApiError(response, options.operation);
    }

    const json = await readResponseJson(
      response,
      options.operation,
      RESPONSE_BYTE_BUDGETS[options.operation]
    );
    const parsed = options.schema.safeParse(json);

    if (!parsed.success) {
      throw new ApiClientError({
        code: "INVALID_API_RESPONSE",
        details: { issues: parsed.error.issues },
        message: `The backend returned an invalid response for ${path}.`,
        requestId: response.headers.get("x-request-id") ?? undefined,
        status: response.status
      });
    }

    return parsed.data;
  }

  private ensureCompatible() {
    if (this.mode === "demo") {
      return Promise.reject(
        new ApiClientError({
          code: "DEMO_MODE",
          message: "Backend requests are disabled in explicit demo mode.",
          status: 0
        })
      );
    }

    this.compatibility ??= Promise.all([
      this.getVersion(),
      this.getReadiness(),
      this.getSupported()
    ])
      .then(([version, readiness, supported]) =>
        assertBackendCompatibilityWithRevision({
          expectedNetwork: this.expectedNetwork,
          expectedSchemaRevision: this.expectedSchemaRevision,
          mode: this.mode,
          readiness,
          supported,
          version
        })
      )
      .catch((error: unknown) => {
        this.compatibility = undefined;
        throw error;
      });

    return this.compatibility;
  }
}

export type SchemaRevisionStatus = "compatible" | "incompatible" | "unknown";

export type BackendContract = {
  environment: string;
  network: NetworkId;
  revisionStatus: SchemaRevisionStatus;
  version: string;
  x402Version: 2;
};

export function assertBackendCompatibility({
  expectedNetwork,
  mode,
  readiness,
  supported,
  version
}: {
  expectedNetwork: NetworkId;
  mode: RuntimeEnvironment;
  readiness: Readiness;
  supported: ReturnType<typeof supportedSchema.parse>;
  version: ReturnType<typeof versionSchema.parse>;
}): BackendContract {
  return assertBackendCompatibilityWithRevision({
    expectedNetwork,
    mode,
    readiness,
    supported,
    version
  });
}

export function assertBackendCompatibilityWithRevision({
  expectedNetwork,
  expectedSchemaRevision,
  mode,
  readiness,
  supported,
  version
}: {
  expectedNetwork: NetworkId;
  expectedSchemaRevision?: string;
  mode: RuntimeEnvironment;
  readiness: Readiness;
  supported: ReturnType<typeof supportedSchema.parse>;
  version: ReturnType<typeof versionSchema.parse>;
}): BackendContract {
  if (version.version !== supportedBackendApiVersion) {
    throw new ApiClientError({
      code: "UNSUPPORTED_BACKEND_VERSION",
      message: `Backend API ${version.version} is unsupported; expected ${supportedBackendApiVersion}.`,
      status: 409
    });
  }

  if (version.environment !== mode || readiness.environment !== mode) {
    throw new ApiClientError({
      code: "UNSUPPORTED_BACKEND_VERSION",
      message: `Backend environment does not match frontend mode ${mode}.`,
      status: 409
    });
  }

  const exactKind = supported.kinds.find(
    (kind) => kind.x402Version === 2 && kind.scheme === "exact" && kind.network === expectedNetwork
  );
  if (!readiness.ok || !readiness.capabilities.exact || exactKind === undefined) {
    throw new ApiClientError({
      code: "UNSUPPORTED_CAPABILITY",
      message: `Backend is not ready for x402 v2 exact payments on ${expectedNetwork}.`,
      status: 503
    });
  }

  const backendRev = version.commit ?? version.version;
  const expectedRev = expectedSchemaRevision ?? supportedBackendApiVersion;

  let revisionStatus: SchemaRevisionStatus = "compatible";
  if (!backendRev || !expectedRev) {
    revisionStatus = "unknown";
  } else if (backendRev !== expectedRev && version.version !== expectedRev) {
    revisionStatus = "incompatible";
  }

  return {
    environment: version.environment,
    network: expectedNetwork,
    revisionStatus,
    version: version.version,
    x402Version: 2
  };
}

export const apiClient = new LumenBazaarApiClient();

function toDiscoveryMetadata(input: CreateResourceInput) {
  const { sellerId, ...resource } = input;

  return {
    metadataVersion: 1,
    sellerId,
    resource
  };
}

function buildUrl(
  baseUrl: string,
  path: string,
  query: Record<string, string | number | boolean | null | undefined> | undefined
) {
  const url = new URL(path, `${baseUrl}/`);

  if (query !== undefined) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== "") {
        url.searchParams.set(key, String(value));
      }
    }
  }

  return url.toString();
}

function createRequestId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `lumen-web-${crypto.randomUUID()}`;
  }

  return `lumen-web-${Date.now()}`;
}

async function parseApiError(response: Response, operation: ApiOperation) {
  const body = await readResponseJson(response, operation, RESPONSE_BYTE_BUDGETS.errorBody);
  const retryAfterHeader = response.headers.get("retry-after");
  const { retryAfterMs, retryDeadline } = parseRetryAfter(retryAfterHeader, response.status);
  const parsed = apiFailureSchema.safeParse(body);

  if (parsed.success) {
    return toClientError(response.status, parsed.data, retryAfterMs, retryDeadline);
  }

  return new ApiClientError({
    code: "INTERNAL_ERROR",
    message: `Request failed with HTTP ${response.status}.`,
    requestId: response.headers.get("x-request-id") ?? undefined,
    retryAfterMs,
    retryDeadline,
    status: response.status
  });
}

/**
 * Reads a JSON body within the operation's byte budget. An over-budget body
 * becomes RESPONSE_TOO_LARGE before any of it is parsed; the error names the
 * operation and limit and never carries response content.
 */
async function readResponseJson(response: Response, operation: ApiOperation, limitBytes: number) {
  try {
    return await readBoundedJson(response, operation, limitBytes);
  } catch (error) {
    if (error instanceof ResponseTooLargeError) {
      throw new ApiClientError({
        code: "RESPONSE_TOO_LARGE",
        details: { limitBytes: error.limitBytes, operation: error.operation },
        message: error.message,
        requestId: response.headers.get("x-request-id") ?? undefined,
        status: response.status
      });
    }
    // A body that cannot be read is treated like one that cannot be parsed.
    return null;
  }
}

function parseRetryAfter(
  headerValue: string | null,
  status: number,
  now = Date.now()
): { retryAfterMs: number | undefined; retryDeadline: number | undefined } {
  if (!headerValue) {
    if (status === 503 || status === 429) {
      const defaultSeconds = status === 503 ? 30 : 15;
      const retryAfterMs = defaultSeconds * 1000;
      return {
        retryAfterMs,
        retryDeadline: now + retryAfterMs
      };
    }
    return { retryAfterMs: undefined, retryDeadline: undefined };
  }

  const trimmed = headerValue.trim();
  let retryAfterMs: number | undefined = undefined;

  if (/^\d+$/.test(trimmed)) {
    const seconds = Number(trimmed);
    if (Number.isFinite(seconds) && seconds >= 0) {
      retryAfterMs = seconds * 1000;
    }
  } else {
    const parsedDate = Date.parse(trimmed);
    if (!isNaN(parsedDate)) {
      const diff = parsedDate - now;
      if (diff > 0) {
        retryAfterMs = diff;
      } else {
        retryAfterMs = 0;
      }
    }
  }

  if (retryAfterMs === undefined) {
    const fallbackSeconds = status === 503 ? 30 : 15;
    retryAfterMs = fallbackSeconds * 1000;
  } else {
    const maxWindowMs = 24 * 60 * 60 * 1000;
    if (retryAfterMs > maxWindowMs) {
      retryAfterMs = maxWindowMs;
    }
  }

  return {
    retryAfterMs,
    retryDeadline: now + retryAfterMs
  };
}

function toClientError(
  status: number,
  failure: ApiFailure,
  retryAfterMs?: number,
  retryDeadline?: number
) {
  return new ApiClientError({
    code: failure.error.code,
    details: failure.error.details,
    message: failure.error.message,
    requestId: failure.requestId,
    retryAfterMs,
    retryDeadline,
    status
  });
}
