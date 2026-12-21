import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { stellarNetworks } from "@/config/networks";
import { apiClient } from "@/services/api/client";
import { createEmptyDraft, updateDraft, type ResourceDraft } from "@/services/resource-creation";

import { ResourceWizardBasicInfo } from "./resource-wizard-basic-info";
import { ResourceWizardPricing } from "./resource-wizard-pricing";

const userAddress = "GBZXN7PIRZGNMHGAIQW7QEJWW36L5CVVNRYANMDW2G3QOF2VCR4DQSQE";
const defaultAssetIssuer = stellarNetworks["stellar:testnet"].defaultAssetIssuer;

function renderWithQuery(ui: React.ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

function StatefulBasicInfo({ initial, onNext }: { initial: ResourceDraft; onNext: () => void }) {
  const [draft, setDraft] = useState(initial);
  return (
    <ResourceWizardBasicInfo
      draft={draft}
      onNext={onNext}
      onUpdate={(updates) => setDraft((current) => ({ ...current, ...updates }))}
    />
  );
}

function StatefulPricing({ initial, onNext }: { initial: ResourceDraft; onNext: () => void }) {
  const [draft, setDraft] = useState(initial);
  return (
    <ResourceWizardPricing
      draft={draft}
      onNext={onNext}
      onPrev={vi.fn()}
      onUpdate={(updates) => setDraft((current) => ({ ...current, ...updates }))}
    />
  );
}

describe("autofill safeguards", () => {
  it("marks endpoint and route fields so password managers leave them alone", () => {
    renderWithQuery(<StatefulBasicInfo initial={createEmptyDraft()} onNext={vi.fn()} />);

    const url = screen.getByLabelText(/Endpoint URL/);
    expect(url).toHaveAttribute("autocomplete", "off");
    expect(url).toHaveAttribute("data-1p-ignore", "true");
    expect(screen.getByLabelText(/Route template/)).toHaveAttribute("autocomplete", "off");
  });

  it("rejects autofilled endpoint values that fail validation", () => {
    const onNext = vi.fn();
    renderWithQuery(<StatefulBasicInfo initial={createEmptyDraft()} onNext={onNext} />);

    fireEvent.change(screen.getByLabelText(/Resource name/), {
      target: { value: "Autofilled resource" }
    });
    fireEvent.change(screen.getByLabelText(/Description/), {
      target: { value: "Autofilled description" }
    });
    fireEvent.change(screen.getByLabelText(/Endpoint URL/), {
      target: { value: "not-a-url" }
    });
    fireEvent.change(screen.getByLabelText(/Route template/), {
      target: { value: "/weather/{city}" }
    });
    fireEvent.click(screen.getByRole("button", { name: /Continue to pricing/ }));

    expect(screen.getByText(/Must be a valid URL/)).toBeInTheDocument();
    expect(onNext).not.toHaveBeenCalled();
  });

  it("keeps paste available on wallet and amount fields and accepts locale input", async () => {
    vi.spyOn(apiClient, "getNetworks").mockResolvedValue({
      networks: [
        {
          assets: [{ code: "USDC", decimals: 7, issuer: defaultAssetIssuer }],
          displayName: "Stellar Testnet",
          id: "stellar:testnet"
        }
      ]
    } as Awaited<ReturnType<typeof apiClient.getNetworks>>);

    const onNext = vi.fn();
    const draft = updateDraft(createEmptyDraft(), {
      amount: "0.05",
      assetCode: "USDC",
      assetIssuer: defaultAssetIssuer,
      network: "stellar:testnet",
      payTo: userAddress
    });

    renderWithQuery(<StatefulPricing initial={draft} onNext={onNext} />);

    const payTo = screen.getByLabelText(/Payment recipient/);
    const amount = screen.getByLabelText(/Amount/);

    expect(payTo).toHaveAttribute("autocomplete", "off");
    expect(payTo).toHaveAttribute("data-1p-ignore", "true");
    expect(amount).toHaveAttribute("autocomplete", "off");
    expect(amount).toHaveAttribute("inputmode", "decimal");

    fireEvent.change(payTo, { target: { value: userAddress } });
    fireEvent.change(amount, { target: { value: "0,05" } });
    await waitFor(() => expect(screen.getByText("USDC (decimals: 7)")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /Continue to metadata/ }));

    await waitFor(() => expect(onNext).toHaveBeenCalledTimes(1));
  });

  it("does not allow autofilled wallet or amount values to bypass validation", async () => {
    const onNext = vi.fn();
    const draft = updateDraft(createEmptyDraft(), {
      amount: "1,234.56",
      assetCode: "USDC",
      assetIssuer: defaultAssetIssuer,
      network: "stellar:testnet",
      payTo: "password-manager-value"
    });

    renderWithQuery(<StatefulPricing initial={draft} onNext={onNext} />);

    await waitFor(() => expect(screen.getByText("USDC (decimals: 7)")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /Continue to metadata/ }));

    expect(screen.getByText(/ambiguous/)).toBeInTheDocument();
    expect(screen.getByText(/Must be a valid Stellar address/)).toBeInTheDocument();
    expect(onNext).not.toHaveBeenCalled();
  });
});
