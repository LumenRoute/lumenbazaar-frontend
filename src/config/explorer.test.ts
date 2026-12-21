import { describe, expect, it } from "vitest";

import {
  buildExplorerUrl,
  explorerAccountUrl,
  explorerContractUrl,
  explorerTransactionUrl,
  isTrustedExplorerUrl
} from "./explorer";

const VALID_TX = "8b54ad6f02d48fef51d92f2db1a4d4d069e9449ce9a4f27b9a6c6e6d88f9d631";
const VALID_ACCOUNT = "GBZXN7PIRZGNMHGAIQW7QEJWW36L5CVVNRYANMDW2G3QOF2VCR4DQSQE";
const VALID_CONTRACT = "CBZXN7PIRZGNMHGAIQW7QEJWW36L5CVVNRYANMDW2G3QOF2VCR4DQSQE";

describe("network-aware explorer URLs", () => {
  it("builds deterministic URLs for each object type and network", () => {
    expect(explorerTransactionUrl("stellar:testnet", VALID_TX)).toBe(
      `https://stellar.expert/explorer/testnet/tx/${VALID_TX}`
    );
    expect(explorerTransactionUrl("stellar:pubnet", VALID_TX)).toBe(
      `https://stellar.expert/explorer/public/tx/${VALID_TX}`
    );
    expect(explorerAccountUrl("stellar:testnet", VALID_ACCOUNT)).toBe(
      `https://stellar.expert/explorer/testnet/account/${VALID_ACCOUNT}`
    );
    expect(explorerContractUrl("stellar:pubnet", VALID_CONTRACT)).toBe(
      `https://stellar.expert/explorer/public/contract/${VALID_CONTRACT}`
    );
  });

  it("returns no link for malformed identifiers", () => {
    expect(explorerTransactionUrl("stellar:testnet", "not-a-hash")).toBeNull();
    expect(explorerTransactionUrl("stellar:testnet", VALID_TX.slice(0, 63))).toBeNull();
    expect(buildExplorerUrl("stellar:testnet", "account", VALID_CONTRACT)).toBeNull();
    expect(buildExplorerUrl("stellar:testnet", "contract", VALID_ACCOUNT)).toBeNull();
    expect(explorerAccountUrl("stellar:testnet", "")).toBeNull();
    expect(explorerContractUrl("stellar:pubnet", null)).toBeNull();
  });

  it("keeps testnet and pubnet links separate", () => {
    const testnetUrl = explorerTransactionUrl("stellar:testnet", VALID_TX)!;
    const pubnetUrl = explorerTransactionUrl("stellar:pubnet", VALID_TX)!;
    expect(isTrustedExplorerUrl(testnetUrl, "stellar:testnet")).toBe(true);
    expect(isTrustedExplorerUrl(testnetUrl, "stellar:pubnet")).toBe(false);
    expect(isTrustedExplorerUrl(pubnetUrl, "stellar:pubnet")).toBe(true);
    expect(isTrustedExplorerUrl(pubnetUrl, "stellar:testnet")).toBe(false);
  });

  it("rejects untrusted origins and non-HTTPS schemes", () => {
    expect(
      isTrustedExplorerUrl(
        `https://evil.example/explorer/testnet/tx/${VALID_TX}`,
        "stellar:testnet"
      )
    ).toBe(false);
    expect(
      isTrustedExplorerUrl(
        `http://stellar.expert/explorer/testnet/tx/${VALID_TX}`,
        "stellar:testnet"
      )
    ).toBe(false);
    expect(
      isTrustedExplorerUrl(
        `https://stellar.expert.evil.example/explorer/testnet/tx/${VALID_TX}`,
        "stellar:testnet"
      )
    ).toBe(false);
  });
});
