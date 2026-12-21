import { describe, expect, it } from "vitest";

import { createEmptyDraft, updateDraft, type ResourceDraft } from "@/services/resource-creation";

import {
  readWizardStepFromSearch,
  resolveWizardStep,
  withWizardStepQuery,
  type WizardStep
} from "./resource-wizard-url";

const steps: Array<{ id: WizardStep }> = [
  { id: "basic-info" },
  { id: "pricing" },
  { id: "metadata" },
  { id: "snippets" },
  { id: "publish" }
];

function validDraft(): ResourceDraft {
  return updateDraft(createEmptyDraft(), {
    amount: "0.05",
    assetCode: "USDC",
    assetIssuer: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
    description: "Weather data",
    inputSchema: { properties: { city: { type: "string" } }, type: "object" },
    name: "Weather API",
    network: "stellar:testnet",
    outputSchema: { properties: { temp: { type: "number" } }, type: "object" },
    payTo: "GBZXN7PIRZGNMHGAIQW7QEJWW36L5CVVNRYANMDW2G3QOF2VCR4DQSQE",
    routeTemplate: "/weather/{city}",
    type: "http",
    url: "https://example.test/weather"
  });
}

describe("resource wizard step URLs", () => {
  it("restores a valid step from the URL", () => {
    const draft = validDraft();
    expect(resolveWizardStep("metadata", draft, steps)).toEqual({
      redirected: false,
      step: "metadata"
    });
  });

  it("redirects malformed step identifiers to the first step", () => {
    expect(resolveWizardStep("not-a-step", validDraft(), steps)).toEqual({
      redirected: true,
      step: "basic-info"
    });
    expect(resolveWizardStep(null, validDraft(), steps)).toEqual({
      redirected: true,
      step: "basic-info"
    });
  });

  it("redirects steps with incomplete prerequisites to the nearest valid step", () => {
    const empty = createEmptyDraft();
    expect(resolveWizardStep("publish", empty, steps)).toEqual({
      redirected: true,
      step: "basic-info"
    });

    const basicOnly = updateDraft(empty, {
      description: "Weather data",
      name: "Weather API",
      routeTemplate: "/weather",
      type: "http",
      url: "https://example.test/weather"
    });
    expect(resolveWizardStep("publish", basicOnly, steps)).toEqual({
      redirected: true,
      step: "pricing"
    });

    const noMetadata = updateDraft(basicOnly, {
      amount: "0.05",
      assetCode: "USDC",
      network: "stellar:testnet",
      payTo: "GBZXN7PIRZGNMHGAIQW7QEJWW36L5CVVNRYANMDW2G3QOF2VCR4DQSQE"
    });
    expect(resolveWizardStep("snippets", noMetadata, steps)).toEqual({
      redirected: true,
      step: "metadata"
    });
  });

  it("allows navigation to every step when the draft is complete", () => {
    const draft = validDraft();
    for (const step of steps) {
      expect(resolveWizardStep(step.id, draft, steps)).toEqual({
        redirected: false,
        step: step.id
      });
    }
  });

  it("writes only the canonical step id to the query string", () => {
    const query = withWizardStepQuery("?resourceId=res_1&name=Secret", "pricing");
    const params = new URLSearchParams(query);
    expect(params.get("step")).toBe("pricing");
    expect(params.get("resourceId")).toBe("res_1");
    expect(readWizardStepFromSearch(`?${query}`)).toBe("pricing");
  });
});
