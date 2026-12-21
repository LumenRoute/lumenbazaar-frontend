"use client";

import { Code2 } from "lucide-react";
import { useMemo, useState } from "react";

import { Card, CardBody, CardHeader } from "@/components/ui/card";
import {
  WEBHOOK_EVENT_TYPES,
  getWebhookPayloadPreview,
  webhookEventVersions,
  type WebhookEventType
} from "@/services/webhook-payload-previews";

type SellerWebhookPreviewProps = {
  initialEventType?: WebhookEventType;
  initialVersion?: string;
};

export function SellerWebhookPreview({
  initialEventType = "payment.settled",
  initialVersion
}: SellerWebhookPreviewProps = {}) {
  const versions = webhookEventVersions(initialEventType);
  const [eventType, setEventType] = useState<WebhookEventType>(initialEventType);
  const [version, setVersion] = useState(initialVersion ?? versions[0] ?? "1.0");

  const result = useMemo(() => getWebhookPayloadPreview(eventType, version), [eventType, version]);

  function handleEventChange(nextEvent: WebhookEventType) {
    setEventType(nextEvent);
    const nextVersions = webhookEventVersions(nextEvent);
    if (!nextVersions.includes(version)) {
      setVersion(nextVersions[0] ?? "1.0");
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-slate-950">Webhook payload previews</h2>
          <p className="text-sm text-slate-600">
            Sanitized examples from published event schemas. Secret and sensitive payment fields are
            masked.
          </p>
        </div>
        <Code2 aria-hidden="true" className="h-5 w-5 shrink-0 text-teal-700" />
      </CardHeader>
      <CardBody className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm">
            <span className="font-medium text-slate-700">Event type</span>
            <select
              className="min-h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-slate-950"
              onChange={(event) => handleEventChange(event.target.value as WebhookEventType)}
              value={eventType}
            >
              {WEBHOOK_EVENT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-medium text-slate-700">Schema version</span>
            <select
              className="min-h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-slate-950"
              onChange={(event) => setVersion(event.target.value)}
              value={version}
            >
              {webhookEventVersions(eventType).map((entry) => (
                <option key={entry} value={entry}>
                  {entry}
                </option>
              ))}
            </select>
          </label>
        </div>

        {result.ok ? (
          <div className="space-y-2" data-testid="webhook-payload-preview">
            <p className="text-xs text-slate-500">
              Showing {result.preview.eventType} schema version {result.preview.schemaVersion}
            </p>
            <pre className="overflow-auto rounded-md bg-slate-950 p-3 text-xs text-green-400">
              {JSON.stringify(result.preview.payload, null, 2)}
            </pre>
          </div>
        ) : (
          <p
            className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800"
            role="alert"
          >
            {result.error}
          </p>
        )}
      </CardBody>
    </Card>
  );
}
