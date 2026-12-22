import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { StatusBadge, operationalStatuses, type OperationalStatus } from "./badge";

const criticalStatuses: OperationalStatus[] = [
  "critical",
  "down",
  "failed",
  "missing",
  "unsupported"
];

function badge() {
  return document.querySelector<HTMLElement>("[data-tone]")!;
}

describe("StatusBadge", () => {
  it.each(operationalStatuses)("pairs %s with an icon and visible text", (status) => {
    render(<StatusBadge status={status} />);

    expect(screen.getByText(status)).toBeInTheDocument();
    expect(badge().querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  });

  it("covers the status vocabulary of the operational views", () => {
    expect(operationalStatuses).toEqual(
      expect.arrayContaining([
        // Payments
        ...["received", "verified", "pending", "settled", "failed"],
        // Service health
        ...["operational", "degraded", "down", "unknown"],
        // Conformance
        ...["passed", "reserved", "missing"],
        // Dependency latency
        ...["healthy", "warning", "critical", "unavailable"],
        // Facilitator capabilities
        ...["supported", "unsupported", "stale"]
      ])
    );
  });

  it("marks critical statuses as danger with an icon no other tone uses", () => {
    const iconsByTone = new Map<string, Set<string>>();

    for (const status of operationalStatuses) {
      const { unmount } = render(<StatusBadge status={status} />);
      const tone = badge().dataset.tone!;
      const icon = badge().querySelector("svg")!.innerHTML;
      iconsByTone.set(tone, (iconsByTone.get(tone) ?? new Set()).add(icon));
      expect(tone === "danger").toBe(criticalStatuses.includes(status));
      unmount();
    }

    const danger = iconsByTone.get("danger")!;
    for (const [tone, icons] of iconsByTone) {
      if (tone === "danger") continue;
      expect([...icons].filter((icon) => danger.has(icon))).toEqual([]);
    }
  });

  it("names what a compact badge describes", () => {
    render(<StatusBadge status="stale" subject="Capability data" />);

    expect(badge()).toHaveTextContent("Capability data: stale");
  });

  it.each(["finalized", "constructor"])(
    "never shows an unrecognized status as success",
    (value) => {
      render(<StatusBadge status={value as OperationalStatus} />);

      expect(badge()).toHaveTextContent(value);
      expect(badge()).toHaveAttribute("data-tone", "neutral");
    }
  );
});
