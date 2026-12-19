import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { WEBHOOK_EVENT_TYPES, getWebhookPayloadPreview } from "@/services/webhook-payload-previews";

import { SellerWebhookPreview } from "./seller-webhook-preview";

describe("seller webhook payload previews", () => {
  it.each(WEBHOOK_EVENT_TYPES)("snapshots the preview for %s", (eventType) => {
    const versions = Object.keys(
      getWebhookPayloadPreview(eventType, "1.0").ok ? { "1.0": true } : {}
    );
    expect(versions).toContain("1.0");

    const { container } = render(<SellerWebhookPreview initialEventType={eventType} />);
    expect(container).toMatchSnapshot();
  });

  it("masks secrets, signatures, and sensitive payment fields", () => {
    const result = getWebhookPayloadPreview("payment.settled", "2.0");
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const text = JSON.stringify(result.preview.payload);
    expect(text).not.toContain("synthetic_signature_value");
    expect(result.preview.payload.signature).toBe("[REDACTED]");
    expect(JSON.stringify(result.preview.payload.data)).toContain("[REDACTED]");
  });

  it("fails clearly for unsupported event versions", () => {
    const result = getWebhookPayloadPreview("payment.settled", "9.9");
    expect(result).toEqual({
      error:
        'Unsupported schema version "9.9" for event "payment.settled". Supported versions: 1.0, 2.0.',
      ok: false
    });

    render(<SellerWebhookPreview initialEventType="payment.settled" initialVersion="9.9" />);
    expect(screen.getByRole("alert")).toHaveTextContent('Unsupported schema version "9.9"');
  });
});
