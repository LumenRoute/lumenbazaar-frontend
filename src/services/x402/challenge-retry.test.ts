import { encodePaymentRequiredHeader } from "@x402/core/http";
import type { PaymentRequired } from "@x402/core/types";
import { describe, expect, it, vi } from "vitest";

import {
  ChallengeTermsChangedError,
  challengeTerms,
  challengeTermsFingerprint,
  diffChallengeTerms,
  requestPaymentChallenge,
  type ChallengeTerms,
  type ExpectedChallengeTerms
} from "./challenge";

const resourceUrl = "https://seller.example/weather?city=Lagos";
const requirement = {
  amount: "500000",
  asset: "CB256KDRXDO2FYJN3YBYZE5KCU46WIIE67DRP5T7HI45DRH2GM6YOJFS",
  extra: {
    assetCode: "USDC",
    assetIssuer: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF"
  },
  maxTimeoutSeconds: 60,
  network: "stellar:testnet",
  payTo: "GBZXN7PIRZGNMHGAIQW7QEJWW36L5CVVNRYANMDW2G3QOF2VCR4DQSQE",
  scheme: "exact"
} as const;
const expected: ExpectedChallengeTerms = {
  amount: requirement.amount,
  asset: requirement.asset,
  network: requirement.network,
  payTo: requirement.payTo,
  resourceUrl
};
const challenge = {
  accepts: [requirement],
  resource: { description: "Current weather", mimeType: "application/json", url: resourceUrl },
  x402Version: 2 as const
};
const changedPayTo = requirement.extra.assetIssuer;
const shownTerms: ChallengeTerms = {
  amount: requirement.amount,
  asset: requirement.asset,
  network: requirement.network,
  payTo: requirement.payTo,
  resourceUrl
};

describe("payment challenge retry fingerprint", () => {
  it("lets an unchanged retry follow the normal path", async () => {
    const result = await requestPaymentChallenge(request(), expected, {
      fetchImpl: challengeFetch(challenge),
      previousTerms: shownTerms
    });

    expect(challengeTerms(result)).toEqual(shownTerms);
  });

  it("ignores reordered keys, accepts order, extra, and extensions", async () => {
    const reordered = {
      x402Version: 2 as const,
      extensions: { bazaar: { tags: ["b", "a"] } },
      resource: { url: resourceUrl, mimeType: "application/json", description: "Weather" },
      accepts: [
        { ...requirement, network: "stellar:pubnet" },
        {
          scheme: "exact",
          payTo: requirement.payTo,
          network: requirement.network,
          maxTimeoutSeconds: requirement.maxTimeoutSeconds,
          extra: { assetIssuer: requirement.extra.assetIssuer, assetCode: "USDC" },
          asset: requirement.asset,
          amount: requirement.amount
        }
      ]
    };

    const result = await requestPaymentChallenge(request(), expected, {
      fetchImpl: challengeFetch(reordered),
      previousTerms: shownTerms
    });

    expect(challengeTermsFingerprint(challengeTerms(result))).toBe(
      challengeTermsFingerprint(shownTerms)
    );
  });

  it("blocks silent reuse when authorization-relevant terms change", async () => {
    const changed = {
      ...challenge,
      accepts: [{ ...requirement, amount: "750000", payTo: changedPayTo }]
    };

    const failure = await requestPaymentChallenge(
      request(),
      { ...expected, amount: "750000", payTo: changedPayTo },
      { fetchImpl: challengeFetch(changed), previousTerms: shownTerms }
    ).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ChallengeTermsChangedError);
    const error = failure as ChallengeTermsChangedError;
    expect(error.code).toBe("CHALLENGE_CHANGED");
    expect(error.changes).toEqual([
      { field: "amount", label: "Atomic amount", next: "750000", previous: "500000" },
      {
        field: "payTo",
        label: "Pay-to address",
        next: changedPayTo,
        previous: requirement.payTo
      }
    ]);
    expect(error.challenge.requirement.amount).toBe("750000");
    expect(error.message).toContain("Atomic amount, Pay-to address");
  });

  it("reports every changed field in a fixed order", () => {
    const next: ChallengeTerms = {
      amount: "1",
      asset: "CNEWASSET",
      network: "stellar:pubnet",
      payTo: "GNEWPAYEE",
      resourceUrl: "https://seller.example/other"
    };

    expect(diffChallengeTerms(shownTerms, next).map((change) => change.field)).toEqual([
      "network",
      "asset",
      "amount",
      "payTo",
      "resourceUrl"
    ]);
    expect(diffChallengeTerms(shownTerms, { ...shownTerms })).toEqual([]);
  });

  it("changes the fingerprint for any changed term", () => {
    const base = challengeTermsFingerprint(shownTerms);
    for (const field of Object.keys(shownTerms) as Array<keyof ChallengeTerms>) {
      expect(
        challengeTermsFingerprint({ ...shownTerms, [field]: `${shownTerms[field]}x` })
      ).not.toBe(base);
    }
  });
});

function request() {
  return {
    headers: [["Accept", "application/json"]] as const,
    method: "GET" as const,
    url: resourceUrl
  };
}

function challengeFetch(value: unknown) {
  return vi.fn(
    async () =>
      new Response(null, {
        headers: { "PAYMENT-REQUIRED": encodePaymentRequiredHeader(value as PaymentRequired) },
        status: 402
      })
  );
}
