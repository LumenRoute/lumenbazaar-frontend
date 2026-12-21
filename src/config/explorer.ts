import type { NetworkId } from "@/config/networks";

export type ExplorerObjectType = "transaction" | "account" | "contract";

/** Trusted explorer origins. Any other host is rejected. */
export const EXPLORER_ALLOWED_HOSTS = ["stellar.expert"] as const;

const EXPLORER_BASE_PATHS: Record<NetworkId, string> = {
  "stellar:pubnet": "/explorer/public",
  "stellar:testnet": "/explorer/testnet"
};

const TRANSACTION_HASH_PATTERN = /^[a-f0-9]{64}$/i;
const ACCOUNT_ID_PATTERN = /^G[A-Z2-7]{55}$/;
const CONTRACT_ID_PATTERN = /^C[A-Z2-7]{55}$/;

export function isValidTransactionId(id: unknown): id is string {
  return typeof id === "string" && TRANSACTION_HASH_PATTERN.test(id);
}

export function isValidAccountId(id: unknown): id is string {
  return typeof id === "string" && ACCOUNT_ID_PATTERN.test(id);
}

export function isValidContractId(id: unknown): id is string {
  return typeof id === "string" && CONTRACT_ID_PATTERN.test(id);
}

export function isValidExplorerId(type: ExplorerObjectType, id: unknown): id is string {
  switch (type) {
    case "transaction":
      return isValidTransactionId(id);
    case "account":
      return isValidAccountId(id);
    case "contract":
      return isValidContractId(id);
    default:
      return false;
  }
}

function explorerSegment(type: ExplorerObjectType) {
  switch (type) {
    case "transaction":
      return "tx";
    case "account":
      return "account";
    case "contract":
      return "contract";
  }
}

/**
 * Returns true only when the URL uses HTTPS, a trusted explorer host, and the
 * exact explorer path for the requested network.
 */
export function isTrustedExplorerUrl(url: string, network: NetworkId): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }

  const allowedHost = EXPLORER_ALLOWED_HOSTS.some(
    (host) => parsed.hostname === host || parsed.hostname.endsWith(`.${host}`)
  );

  if (parsed.protocol !== "https:" || !allowedHost) {
    return false;
  }

  const basePath = EXPLORER_BASE_PATHS[network];
  if (basePath === undefined) {
    return false;
  }

  return parsed.pathname === basePath || parsed.pathname.startsWith(`${basePath}/`);
}

/**
 * Builds a network-aware explorer URL for a validated identifier.
 * Returns null for malformed identifiers, unsupported networks, or untrusted
 * origins so callers never render a broken or cross-network link.
 */
export function buildExplorerUrl(
  network: NetworkId,
  type: ExplorerObjectType,
  id: string | null | undefined
): string | null {
  const basePath = EXPLORER_BASE_PATHS[network];
  if (basePath === undefined || !isValidExplorerId(type, id)) {
    return null;
  }

  const url = `https://stellar.expert${basePath}/${explorerSegment(type)}/${id}`;
  return isTrustedExplorerUrl(url, network) ? url : null;
}

export function explorerTransactionUrl(
  network: NetworkId,
  transactionHash: string | null | undefined
): string | null {
  return buildExplorerUrl(network, "transaction", transactionHash);
}

export function explorerAccountUrl(
  network: NetworkId,
  accountId: string | null | undefined
): string | null {
  return buildExplorerUrl(network, "account", accountId);
}

export function explorerContractUrl(
  network: NetworkId,
  contractId: string | null | undefined
): string | null {
  return buildExplorerUrl(network, "contract", contractId);
}
