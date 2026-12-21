import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  buildResourcePublishPayload,
  createEmptyDraft,
  type ResourceDraft
} from "@/services/resource-creation";

import { ResourceWizardPublish } from "./resource-wizard-publish";

const mocks = vi.hoisted(() => ({
  checkResourceReachability: vi.fn(),
  createResource: vi.fn(),
  validateResource: vi.fn()
}));

vi.mock("@/services/api/client", () => ({
  apiClient: {
    checkResourceReachability: mocks.checkResourceReachability,
    createResource: mocks.createResource,
    validateResource: mocks.validateResource
  }
}));

vi.mock("./seller-session-provider", () => ({
  useSellerSession: () => ({ canMutate: true })
}));

function completeDraft(): ResourceDraft {
  return {
    ...createEmptyDraft(),
    amount: "0.05",
    assetCode: "USDC",
    assetIssuer: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
    description: "Weather data for a city",
    inputSchema: { properties: { city: { type: "string" } }, type: "object" },
    name: "Weather API",
    network: "stellar:testnet",
    outputSchema: { type: "object" },
    payTo: "GBZXN7PIRZGNMHGAIQW7QEJWW36L5CVVNRYANMDW2G3QOF2VCR4DQSQE",
    routeTemplate: "/weather/{city}",
    url: "https://example.test/weather"
  };
}

beforeEach(() => {
  mocks.checkResourceReachability.mockReset();
  mocks.createResource.mockReset();
  mocks.validateResource.mockReset();
  mocks.createResource.mockResolvedValue({});
  mocks.validateResource.mockResolvedValue({ errors: [], valid: true, warnings: [] });
});

describe("ResourceWizardPublish preview", () => {
  it("renders the same normalized payload it validates and submits", async () => {
    const draft = completeDraft();
    const expected = buildResourcePublishPayload(draft, "seller_1");
    const user = userEvent.setup();

    render(<ResourceWizardPublish draft={draft} onPrev={vi.fn()} sellerId="seller_1" />);

    expect(await screen.findByText("Resource is valid and ready to publish")).toBeInTheDocument();
    expect(screen.getByText(expected.name)).toBeInTheDocument();
    expect(screen.getByText(expected.description)).toBeInTheDocument();
    expect(screen.getByText(expected.url)).toBeInTheDocument();
    expect(screen.getByText(/Not submitted: createdAt, updatedAt, status/)).toBeInTheDocument();
    expect(mocks.validateResource).toHaveBeenCalledWith(expected);

    await user.click(screen.getByRole("button", { name: "Publish resource" }));

    await waitFor(() => expect(mocks.createResource).toHaveBeenCalledWith(expected));
  });

  it("shows normalized defaults instead of blank preview values", async () => {
    const draft = {
      ...completeDraft(),
      amount: "",
      assetCode: "",
      assetIssuer: ""
    };

    render(<ResourceWizardPublish draft={draft} onPrev={vi.fn()} sellerId="seller_1" />);

    expect(await screen.findByText("USDC")).toBeInTheDocument();
    expect(screen.getByText("0")).toBeInTheDocument();
    expect(screen.getAllByText("Not included").length).toBeGreaterThan(0);
  });
});

describe("pre-publish endpoint reachability check", () => {
  it("runs only on request and reports a reachable result with reason code and freshness", async () => {
    mocks.checkResourceReachability.mockResolvedValue({
      checkedAt: new Date().toISOString(),
      reachable: true,
      reasonCode: "OK"
    });
    const user = userEvent.setup();

    render(<ResourceWizardPublish draft={completeDraft()} onPrev={vi.fn()} sellerId="seller_1" />);
    expect(await screen.findByText("Resource is valid and ready to publish")).toBeInTheDocument();
    expect(mocks.checkResourceReachability).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Check endpoint reachability" }));

    expect(await screen.findByText("Reachable")).toBeInTheDocument();
    expect(screen.getByText("OK")).toBeInTheDocument();
    expect(screen.getByText(/Valid for \d+ more minute/)).toBeInTheDocument();
    expect(screen.getByText(/The endpoint responded to the safe probe/)).toBeInTheDocument();
    expect(mocks.checkResourceReachability).toHaveBeenCalledWith({
      network: "stellar:testnet",
      routeTemplate: "/weather/{city}",
      type: "http",
      url: "https://example.test/weather"
    });
    expect(mocks.createResource).not.toHaveBeenCalled();
  });

  it("blocks publication for hard policy failures", async () => {
    mocks.checkResourceReachability.mockResolvedValue({
      checkedAt: new Date().toISOString(),
      reachable: false,
      reasonCode: "POLICY_PRIVATE_ADDRESS"
    });
    const user = userEvent.setup();

    render(<ResourceWizardPublish draft={completeDraft()} onPrev={vi.fn()} sellerId="seller_1" />);
    await screen.findByText("Resource is valid and ready to publish");
    await user.click(screen.getByRole("button", { name: "Check endpoint reachability" }));

    expect(await screen.findByText("Private address blocked")).toBeInTheDocument();
    expect(
      screen.getByText(/Publishing is blocked until a fresh check passes/)
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publish resource" })).toBeDisabled();
  });

  it("classifies transient failures separately and gives retry guidance", async () => {
    mocks.checkResourceReachability.mockResolvedValue({
      checkedAt: new Date().toISOString(),
      reachable: false,
      reasonCode: "TIMEOUT"
    });
    const user = userEvent.setup();

    render(<ResourceWizardPublish draft={completeDraft()} onPrev={vi.fn()} sellerId="seller_1" />);
    await screen.findByText("Resource is valid and ready to publish");
    await user.click(screen.getByRole("button", { name: "Check endpoint reachability" }));

    expect(await screen.findByText("Timed out")).toBeInTheDocument();
    expect(screen.getByText(/Retry after checking its availability/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publish resource" })).toBeEnabled();
  });

  it("treats unknown reason codes as blocking and never reuses expired results", async () => {
    mocks.checkResourceReachability.mockResolvedValueOnce({
      checkedAt: new Date().toISOString(),
      reachable: false,
      reasonCode: "SOMETHING_NEW"
    });
    const user = userEvent.setup();
    const { unmount } = render(
      <ResourceWizardPublish draft={completeDraft()} onPrev={vi.fn()} sellerId="seller_1" />
    );
    await screen.findByText("Resource is valid and ready to publish");
    await user.click(screen.getByRole("button", { name: "Check endpoint reachability" }));

    expect(await screen.findByText("Unknown probe result")).toBeInTheDocument();
    expect(screen.getByText("UNKNOWN_REASON")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publish resource" })).toBeDisabled();
    unmount();

    mocks.checkResourceReachability.mockResolvedValueOnce({
      checkedAt: new Date(Date.now() - 10 * 60 * 1000).toISOString(),
      reachable: true,
      reasonCode: "OK"
    });
    render(<ResourceWizardPublish draft={completeDraft()} onPrev={vi.fn()} sellerId="seller_1" />);
    await screen.findByText("Resource is valid and ready to publish");
    await user.click(screen.getByRole("button", { name: "Check endpoint reachability" }));

    expect(await screen.findByText(/Result expired\. Run the check again/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publish resource" })).toBeDisabled();
  });
});
