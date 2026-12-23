/**
 * Client-side response size limits.
 *
 * Every backend call names its operation, and each operation has a byte
 * budget. A response is rejected before JSON parsing when its declared
 * Content-Length is over budget, and the body stream is cancelled as soon as
 * the bytes actually received pass the budget, so a missing, invalid or
 * understated Content-Length cannot get an oversized body parsed.
 */

const KiB = 1024;
const MiB = 1024 * KiB;

export const RESPONSE_BYTE_BUDGETS = {
  getHealth: 16 * KiB,
  getVersion: 16 * KiB,
  getReadiness: 64 * KiB,
  getSupported: 64 * KiB,
  getNetworks: 64 * KiB,
  getCapabilities: 256 * KiB,
  listResources: 2 * MiB,
  listSellerResources: 2 * MiB,
  searchResources: 2 * MiB,
  getResource: 512 * KiB,
  getResourceUnpublishImpact: 256 * KiB,
  createSeller: 64 * KiB,
  requestDomainChallenge: 64 * KiB,
  submitDomainVerification: 64 * KiB,
  verifyPayment: 128 * KiB,
  settlePayment: 128 * KiB,
  getReceipt: 128 * KiB,
  listConformanceRuns: 1 * MiB,
  validateResource: 256 * KiB,
  createResource: 512 * KiB,
  checkResourceReachability: 64 * KiB,
  /** Error bodies only carry a code, message and request id. */
  errorBody: 64 * KiB
} as const satisfies Record<string, number>;

export type ApiOperation = Exclude<keyof typeof RESPONSE_BYTE_BUDGETS, "errorBody">;

export class ResponseTooLargeError extends Error {
  readonly operation: string;
  readonly limitBytes: number;
  /** Content-Length the server declared, when it was a valid number. */
  readonly declaredBytes: number | undefined;

  constructor({
    declaredBytes,
    limitBytes,
    operation
  }: {
    declaredBytes?: number;
    limitBytes: number;
    operation: string;
  }) {
    // The message names the operation and limit only, never response content.
    super(`The ${operation} response exceeded the ${formatBytes(limitBytes)} size limit.`);
    this.name = "ResponseTooLargeError";
    this.operation = operation;
    this.limitBytes = limitBytes;
    this.declaredBytes = declaredBytes;
  }
}

/** A Content-Length is only trusted when it is a plain non-negative integer. */
export function parseContentLength(value: string | null): number | undefined {
  if (value === null) return undefined;
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return undefined;
  const length = Number(trimmed);
  return Number.isSafeInteger(length) ? length : undefined;
}

/**
 * Reads the body, stopping once more than `limitBytes` have arrived.
 * Throws {@link ResponseTooLargeError} without returning any of the body.
 */
export async function readBoundedBytes(
  response: Response,
  operation: string,
  limitBytes: number
): Promise<Uint8Array> {
  const declaredBytes = parseContentLength(response.headers.get("content-length"));

  if (declaredBytes !== undefined && declaredBytes > limitBytes) {
    await response.body?.cancel().catch(() => undefined);
    throw new ResponseTooLargeError({ declaredBytes, limitBytes, operation });
  }

  if (response.body === null) {
    return new Uint8Array(0);
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > limitBytes) {
      await reader.cancel().catch(() => undefined);
      throw new ResponseTooLargeError({ declaredBytes, limitBytes, operation });
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/** Bounded read followed by JSON parsing; an unparseable body yields null. */
export async function readBoundedJson(
  response: Response,
  operation: string,
  limitBytes: number
): Promise<unknown> {
  const bytes = await readBoundedBytes(response, operation, limitBytes);
  if (bytes.byteLength === 0) return null;
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  } catch {
    return null;
  }
}

function formatBytes(bytes: number) {
  if (bytes >= MiB && bytes % MiB === 0) return `${bytes / MiB} MiB`;
  if (bytes >= KiB && bytes % KiB === 0) return `${bytes / KiB} KiB`;
  return `${bytes} bytes`;
}
