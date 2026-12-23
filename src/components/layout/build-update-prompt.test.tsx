import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";

import { BuildUpdatePrompt } from "./build-update-prompt";

describe("BuildUpdatePrompt", () => {
  it("renders nothing when update is not available", () => {
    const { container } = render(
      <BuildUpdatePrompt
        isAvailable={false}
        onRefresh={vi.fn()}
        onDismiss={vi.fn()}
      />
    );

    expect(container.firstChild).toBeNull();
  });

  it("renders prompt when update is available", async () => {
    render(
      <BuildUpdatePrompt
        isAvailable={true}
        onRefresh={vi.fn()}
        onDismiss={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText(/new version.*available/i)).toBeInTheDocument();
    });
  });

  it("displays appropriate messaging", async () => {
    render(
      <BuildUpdatePrompt
        isAvailable={true}
        onRefresh={vi.fn()}
        onDismiss={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(
        screen.getByText(/new version of LumenBazaar is available/i)
      ).toBeInTheDocument();
      expect(
        screen.getByText(/refresh.*load the latest build/i)
      ).toBeInTheDocument();
    });
  });

  it("calls onRefresh when refresh button is clicked", async () => {
    const onRefresh = vi.fn();
    render(
      <BuildUpdatePrompt
        isAvailable={true}
        onRefresh={onRefresh}
        onDismiss={vi.fn()}
      />
    );

    await waitFor(() => {
      const refreshButton = screen.getByRole("button", { name: /refresh now/i });
      fireEvent.click(refreshButton);
    });

    expect(onRefresh).toHaveBeenCalledOnce();
  });

  it("calls onDismiss when dismiss button is clicked", async () => {
    const onDismiss = vi.fn();
    render(
      <BuildUpdatePrompt
        isAvailable={true}
        onRefresh={vi.fn()}
        onDismiss={onDismiss}
      />
    );

    await waitFor(() => {
      const dismissButton = screen.getByLabelText(/dismiss/i);
      fireEvent.click(dismissButton);
    });

    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it("hides prompt after refresh is clicked", async () => {
    render(
      <BuildUpdatePrompt
        isAvailable={true}
        onRefresh={vi.fn()}
        onDismiss={vi.fn()}
      />
    );

    await waitFor(() => {
      const refreshButton = screen.getByRole("button", { name: /refresh now/i });
      fireEvent.click(refreshButton);
    });

    await waitFor(() => {
      expect(screen.queryByText(/new version.*available/i)).not.toBeInTheDocument();
    });
  });

  it("hides prompt after dismiss is clicked", async () => {
    render(
      <BuildUpdatePrompt
        isAvailable={true}
        onRefresh={vi.fn()}
        onDismiss={vi.fn()}
      />
    );

    await waitFor(() => {
      const dismissButton = screen.getByLabelText(/dismiss/i);
      fireEvent.click(dismissButton);
    });

    await waitFor(() => {
      expect(screen.queryByText(/new version.*available/i)).not.toBeInTheDocument();
    });
  });

  it("responds to isAvailable prop changes", async () => {
    const { rerender } = render(
      <BuildUpdatePrompt
        isAvailable={false}
        onRefresh={vi.fn()}
        onDismiss={vi.fn()}
      />
    );

    expect(screen.queryByText(/new version.*available/i)).not.toBeInTheDocument();

    rerender(
      <BuildUpdatePrompt
        isAvailable={true}
        onRefresh={vi.fn()}
        onDismiss={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText(/new version.*available/i)).toBeInTheDocument();
    });
  });

  it("has accessible region label", async () => {
    render(
      <BuildUpdatePrompt
        isAvailable={true}
        onRefresh={vi.fn()}
        onDismiss={vi.fn()}
      />
    );

    await waitFor(() => {
      const region = screen.getByRole("region", {
        name: /build update available/i
      });
      expect(region).toBeInTheDocument();
    });
  });

  it("has accessible icon", async () => {
    render(
      <BuildUpdatePrompt
        isAvailable={true}
        onRefresh={vi.fn()}
        onDismiss={vi.fn()}
      />
    );

    await waitFor(() => {
      // The Download icon should be hidden from screen readers
      const icon = screen.getByRole("region").querySelector("svg");
      expect(icon?.parentElement).toHaveAttribute("aria-hidden", "true");
    });
  });

  it("preserves unsaved work message", async () => {
    render(
      <BuildUpdatePrompt
        isAvailable={true}
        onRefresh={vi.fn()}
        onDismiss={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(
        screen.getByText(/unsaved work is preserved/i)
      ).toBeInTheDocument();
    });
  });
});
