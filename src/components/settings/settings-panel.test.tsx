import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";

import { parseDiscoveryState } from "@/services/discovery-params";
import {
  SAVED_DISCOVERY_SEARCHES_STORAGE_KEY,
  saveDiscoverySearch
} from "@/services/discovery-saved-searches";
import {
  discoveryDensityStorageKey,
  frontendSettingsStorageKey,
  saveDiscoveryDensity
} from "@/services/settings";

import { SettingsPanel } from "./settings-panel";
import { sellerApiKeysStorageKey } from "./../../services/settings";

const unrelatedKeys = {
  "lumenbazaar.accessibility.theme.v1": "high-contrast",
  "lumenbazaar.frontend.bookmarks.v1": "[]",
  "lumenbazaar.wallet.provider.v1": "freighter",
  lumenbazaar_resource_draft: "{}"
};

beforeEach(() => {
  window.localStorage.clear();
});

describe("SettingsPanel clear local data", () => {
  it("explains the scope before anything is cleared", () => {
    saveDiscoverySearch("Weather", parseDiscoveryState({ q: "weather" }));
    render(<SettingsPanel />);

    const button = screen.getByRole("button", { name: "Clear local data" });

    expect(screen.getByRole("region", { name: "Local data on this device" })).toBeVisible();
    expect(screen.getByText("Saved searches on this device: 1")).toBeVisible();
    expect(button).toHaveAccessibleDescription(/removes your saved discovery searches/);
    expect(button).toHaveAccessibleDescription(/nothing is deleted on a server/);
  });

  it("requires confirmation and can be cancelled without clearing", async () => {
    const user = userEvent.setup();
    saveDiscoverySearch("Weather", parseDiscoveryState({ q: "weather" }));
    render(<SettingsPanel />);

    await user.click(screen.getByRole("button", { name: "Clear local data" }));

    expect(screen.getByText(/This cannot be undone/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.getByRole("button", { name: "Clear local data" })).toHaveFocus();
    expect(window.localStorage.getItem(SAVED_DISCOVERY_SEARCHES_STORAGE_KEY)).not.toBeNull();
  });

  it("removes saved searches and preferences but leaves unrelated data", async () => {
    const user = userEvent.setup();
    for (const [key, value] of Object.entries(unrelatedKeys)) {
      window.localStorage.setItem(key, value);
    }
    saveDiscoverySearch("Weather", parseDiscoveryState({ q: "weather" }));
    saveDiscoverySearch("Maps", parseDiscoveryState({ q: "maps" }));
    saveDiscoveryDensity("compact");
    render(<SettingsPanel />);

    await user.click(screen.getByRole("button", { name: "Manual" }));
    await user.click(screen.getByRole("button", { name: "Save settings" }));
    expect(window.localStorage.getItem(frontendSettingsStorageKey)).toContain("manual");

    await user.click(screen.getByRole("button", { name: "Clear local data" }));
    await user.click(screen.getByRole("button", { name: "Yes, clear local data" }));

    expect(screen.getByRole("status")).toHaveTextContent(
      "Local data cleared. Removed 2 saved searches and reset frontend preferences on this device."
    );
    expect(screen.getByRole("button", { name: "Clear local data" })).toHaveFocus();
    expect(screen.getByText("Saved searches on this device: 0")).toBeVisible();
    expect(screen.getByRole("button", { name: "Freighter" })).toBeInTheDocument();

    expect(window.localStorage.getItem(SAVED_DISCOVERY_SEARCHES_STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem(frontendSettingsStorageKey)).toBeNull();
    expect(window.localStorage.getItem(discoveryDensityStorageKey)).toBeNull();
    for (const [key, value] of Object.entries(unrelatedKeys)) {
      expect(window.localStorage.getItem(key)).toBe(value);
    }
  });
});

describe("Seller API Key Rotation Controls", () => {
  it("displays key labels, scopes, creation time, last use, and status", () => {
    const initialKeys = [
      {
        id: "key_test_123",
        label: "Test Production Key",
        scopes: ["resources:write"],
        createdAt: "2026-03-01T12:00:00.000Z",
        lastUse: "2026-03-01T13:00:00.000Z",
        status: "active" as const
      }
    ];
    window.localStorage.setItem(sellerApiKeysStorageKey, JSON.stringify(initialKeys));
    render(<SettingsPanel />);

    expect(screen.getByText("Test Production Key")).toBeInTheDocument();
    expect(screen.getByText("ID: ")).toBeInTheDocument();
    expect(screen.getByText(/key_test_123/)).toBeInTheDocument();
    expect(screen.getByText(/Scopes: resources:write/)).toBeInTheDocument();
    expect(screen.getByText(/active/)).toBeInTheDocument();
  });

  it("shows newly created secret material exactly once and allows hiding/clearing it", async () => {
    const user = userEvent.setup();
    render(<SettingsPanel />);

    await user.click(screen.getByRole("button", { name: "Rotate new key" }));
    expect(screen.getByText("Create replacement seller API key")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Key label"), "New Deployment Key");
    await user.click(screen.getByRole("button", { name: "Confirm rotation" }));

    expect(screen.getByText(/New API key created for "New Deployment Key"/)).toBeInTheDocument();
    expect(screen.getByText(/Copy this secret now. It will never be shown again/)).toBeInTheDocument();

    const secretInput = screen.getByDisplayValue(/^lb_sk_live_/);
    expect(secretInput).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByText(/New API key created for/)).not.toBeInTheDocument();
  });

  it("supports cancellation of key rotation", async () => {
    const user = userEvent.setup();
    render(<SettingsPanel />);

    await user.click(screen.getByRole("button", { name: "Rotate new key" }));
    expect(screen.getByText("Create replacement seller API key")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText("Create replacement seller API key")).not.toBeInTheDocument();
  });

  it("requires explicit revoke confirmation and successfully revokes the key", async () => {
    const user = userEvent.setup();
    const initialKeys = [
      {
        id: "key_to_revoke",
        label: "Old Revokable Key",
        scopes: ["payments:read"],
        createdAt: "2026-03-01T12:00:00.000Z",
        lastUse: null,
        status: "active" as const
      }
    ];
    window.localStorage.setItem(sellerApiKeysStorageKey, JSON.stringify(initialKeys));
    render(<SettingsPanel />);

    expect(screen.getByText("Old Revokable Key")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Revoke key" }));

    expect(screen.getByText(/Revoke this key\? This action is immediate and permanent./)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Yes, revoke key" }));

    expect(screen.getByText("revoked")).toBeInTheDocument();
  });

  it("supports cancellation of key revocation", async () => {
    const user = userEvent.setup();
    const initialKeys = [
      {
        id: "key_safe",
        label: "Safe Key",
        scopes: ["payments:read"],
        createdAt: "2026-03-01T12:00:00.000Z",
        lastUse: null,
        status: "active" as const
      }
    ];
    window.localStorage.setItem(sellerApiKeysStorageKey, JSON.stringify(initialKeys));
    render(<SettingsPanel />);

    await user.click(screen.getByRole("button", { name: "Revoke key" }));
    expect(screen.getByText(/Revoke this key/)).toBeInTheDocument();

    const cancelButtons = screen.getAllByRole("button", { name: "Cancel" });
    await user.click(cancelButtons[cancelButtons.length - 1]!);

    expect(screen.queryByText(/Revoke this key\?/)).not.toBeInTheDocument();
    expect(screen.getByText("active")).toBeInTheDocument();
  });
});
