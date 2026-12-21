import type { JsonObject, JsonValue } from "@/services/api/schemas";

export const WEBHOOK_EVENT_TYPES = [
  "payment.settled",
  "payment.failed",
  "resource.published",
  "webhook.delivery.failed"
] as const;

export type WebhookEventType = (typeof WEBHOOK_EVENT_TYPES)[number];

export type WebhookPayloadPreview = {
  eventType: WebhookEventType;
  schemaVersion: string;
  schema: JsonObject;
  payload: JsonObject;
};

type VersionedPreview = {
  schema: JsonObject;
  payload: JsonObject;
};

const SENSITIVE_KEY_PATTERN =
  /(secret|signature|authorization|token|api[-_]?key|private[-_]?key|password|card|iban|cvv|account[-_]?number|seed)/i;

/**
 * Recursively masks sensitive fields. Previews are synthetic fixtures, and the
 * mask is a second line of defense so credentials can never reach the UI.
 */
export function sanitizeWebhookPayload(value: JsonValue): JsonValue {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeWebhookPayload(item));
  }

  if (typeof value === "object" && value !== null) {
    const clean: JsonObject = {};
    for (const [key, entry] of Object.entries(value)) {
      clean[key] = SENSITIVE_KEY_PATTERN.test(key) ? "[REDACTED]" : sanitizeWebhookPayload(entry);
    }
    return clean;
  }

  return value;
}

const baseEnvelopeSchema: JsonObject = {
  additionalProperties: false,
  properties: {
    apiVersion: { example: "2026-01-01", type: "string" },
    createdAt: { example: "2026-12-19T10:00:00.000Z", type: "string" },
    eventId: { example: "evt_synthetic_0001", type: "string" },
    eventType: { type: "string" },
    signature: { type: "string" },
    data: { type: "object" }
  },
  required: ["eventId", "eventType", "apiVersion", "createdAt", "data"],
  type: "object"
};

const resourceSchema = {
  additionalProperties: false,
  properties: {
    description: { type: "string" },
    id: { type: "string" },
    inputSchema: { type: "object" },
    name: { type: "string" },
    network: { enum: ["stellar:testnet", "stellar:pubnet"], type: "string" },
    outputSchema: { type: "object" },
    routeTemplate: { type: "string" },
    sellerId: { type: "string" },
    type: { enum: ["http", "mcp"], type: "string" },
    url: { type: "string" }
  },
  required: ["id", "sellerId", "name", "type", "url"],
  type: "object"
} satisfies JsonObject;

const previewCatalog: Record<WebhookEventType, Record<string, VersionedPreview>> = {
  "payment.settled": {
    "1.0": {
      payload: {
        apiVersion: "2026-01-01",
        createdAt: "2026-12-19T10:00:00.000Z",
        data: {
          amount: "0.0500000",
          assetCode: "USDC",
          network: "stellar:testnet",
          paymentAttemptId: "pay_synthetic_0001",
          resourceId: "res_weather_lagos",
          settlementId: "set_synthetic_0001",
          transactionHash: "8b54ad6f02d48fef51d92f2db1a4d4d069e9449ce9a4f27b9a6c6e6d88f9d631"
        },
        eventId: "evt_synthetic_0001",
        eventType: "payment.settled",
        signature: "synthetic_signature_value",
        dataSchemaVersion: "1.0"
      } as JsonObject,
      schema: {
        ...baseEnvelopeSchema,
        properties: {
          ...(baseEnvelopeSchema.properties as JsonObject),
          data: {
            additionalProperties: false,
            properties: {
              amount: { example: "0.0500000", type: "string" },
              assetCode: { example: "USDC", type: "string" },
              network: { example: "stellar:testnet", type: "string" },
              paymentAttemptId: { example: "pay_synthetic_0001", type: "string" },
              resourceId: { example: "res_weather_lagos", type: "string" },
              settlementId: { example: "set_synthetic_0001", type: "string" },
              transactionHash: { type: "string" }
            },
            required: ["paymentAttemptId", "network", "amount", "assetCode", "transactionHash"],
            type: "object"
          }
        }
      } as JsonObject
    },
    "2.0": {
      payload: {
        apiVersion: "2026-06-01",
        createdAt: "2026-12-19T10:00:00.000Z",
        data: {
          amount: "0.0500000",
          assetCode: "USDC",
          network: "stellar:testnet",
          paymentAttemptId: "pay_synthetic_0001",
          payerAccount: "[REDACTED]",
          resourceId: "res_weather_lagos",
          settlementId: "set_synthetic_0001",
          transactionHash: "8b54ad6f02d48fef51d92f2db1a4d4d069e9449ce9a4f27b9a6c6e6d88f9d631"
        },
        eventId: "evt_synthetic_0001",
        eventType: "payment.settled",
        signature: "synthetic_signature_value",
        dataSchemaVersion: "2.0"
      } as JsonObject,
      schema: {
        ...baseEnvelopeSchema,
        properties: {
          ...(baseEnvelopeSchema.properties as JsonObject),
          data: {
            additionalProperties: false,
            properties: {
              amount: { example: "0.0500000", type: "string" },
              assetCode: { example: "USDC", type: "string" },
              network: { example: "stellar:testnet", type: "string" },
              payerAccount: { type: "string" },
              paymentAttemptId: { example: "pay_synthetic_0001", type: "string" },
              resourceId: { example: "res_weather_lagos", type: "string" },
              settlementId: { example: "set_synthetic_0001", type: "string" },
              transactionHash: { type: "string" }
            },
            required: ["paymentAttemptId", "network", "amount", "assetCode", "transactionHash"],
            type: "object"
          }
        }
      } as JsonObject
    }
  },
  "payment.failed": {
    "1.0": {
      payload: {
        apiVersion: "2026-01-01",
        createdAt: "2026-12-19T10:00:00.000Z",
        data: {
          amount: "0.0500000",
          assetCode: "USDC",
          failureCode: "INSUFFICIENT_FUNDS",
          network: "stellar:testnet",
          paymentAttemptId: "pay_synthetic_0002",
          resourceId: "res_weather_lagos"
        },
        eventId: "evt_synthetic_0002",
        eventType: "payment.failed",
        signature: "synthetic_signature_value",
        dataSchemaVersion: "1.0"
      } as JsonObject,
      schema: {
        ...baseEnvelopeSchema,
        properties: {
          ...(baseEnvelopeSchema.properties as JsonObject),
          data: {
            additionalProperties: false,
            properties: {
              amount: { example: "0.0500000", type: "string" },
              assetCode: { example: "USDC", type: "string" },
              failureCode: { example: "INSUFFICIENT_FUNDS", type: "string" },
              network: { example: "stellar:testnet", type: "string" },
              paymentAttemptId: { example: "pay_synthetic_0002", type: "string" },
              resourceId: { example: "res_weather_lagos", type: "string" }
            },
            required: ["paymentAttemptId", "network", "failureCode"],
            type: "object"
          }
        }
      } as JsonObject
    }
  },
  "resource.published": {
    "1.0": {
      payload: {
        apiVersion: "2026-01-01",
        createdAt: "2026-12-19T10:00:00.000Z",
        data: {
          resource: {
            id: "res_weather_lagos",
            inputSchema: { properties: { city: { type: "string" } }, type: "object" },
            name: "Lagos Weather API",
            network: "stellar:testnet",
            outputSchema: { properties: { temperatureC: { type: "number" } }, type: "object" },
            routeTemplate: "/weather/{city}",
            sellerId: "seller_atlas_weather",
            type: "http",
            url: "https://example.test/weather"
          }
        },
        eventId: "evt_synthetic_0003",
        eventType: "resource.published",
        signature: "synthetic_signature_value",
        dataSchemaVersion: "1.0"
      } as JsonObject,
      schema: {
        ...baseEnvelopeSchema,
        properties: {
          ...(baseEnvelopeSchema.properties as JsonObject),
          data: {
            additionalProperties: false,
            properties: { resource: resourceSchema },
            required: ["resource"],
            type: "object"
          }
        }
      } as JsonObject
    }
  },
  "webhook.delivery.failed": {
    "1.0": {
      payload: {
        apiVersion: "2026-01-01",
        createdAt: "2026-12-19T10:00:00.000Z",
        data: {
          deliveryId: "del_synthetic_0001",
          endpointId: "endpoint_synthetic_main",
          endpointSecret: "synthetic_secret_value",
          eventType: "payment.settled",
          responseClass: "5xx",
          retryCount: 3
        },
        eventId: "evt_synthetic_0004",
        eventType: "webhook.delivery.failed",
        signature: "synthetic_signature_value",
        dataSchemaVersion: "1.0"
      } as JsonObject,
      schema: {
        ...baseEnvelopeSchema,
        properties: {
          ...(baseEnvelopeSchema.properties as JsonObject),
          data: {
            additionalProperties: false,
            properties: {
              deliveryId: { type: "string" },
              endpointId: { type: "string" },
              endpointSecret: { type: "string" },
              eventType: { type: "string" },
              responseClass: { enum: ["2xx", "3xx", "4xx", "5xx", "unknown"], type: "string" },
              retryCount: { type: "integer" }
            },
            required: ["deliveryId", "endpointId", "eventType", "retryCount"],
            type: "object"
          }
        }
      } as JsonObject
    }
  }
};

export function webhookEventVersions(eventType: WebhookEventType): string[] {
  return Object.keys(previewCatalog[eventType]).sort();
}

export type WebhookPayloadPreviewResult =
  { ok: true; preview: WebhookPayloadPreview } | { ok: false; error: string };

export function getWebhookPayloadPreview(
  eventType: string,
  version: string
): WebhookPayloadPreviewResult {
  if (!(WEBHOOK_EVENT_TYPES as readonly string[]).includes(eventType)) {
    return {
      error: `Unsupported webhook event type "${eventType}". Supported events: ${WEBHOOK_EVENT_TYPES.join(", ")}.`,
      ok: false
    };
  }

  const typedEvent = eventType as WebhookEventType;
  const catalog = previewCatalog[typedEvent];
  const entry = catalog[version];

  if (entry === undefined) {
    return {
      error: `Unsupported schema version "${version}" for event "${eventType}". Supported versions: ${webhookEventVersions(typedEvent).join(", ")}.`,
      ok: false
    };
  }

  return {
    ok: true,
    preview: {
      eventType: typedEvent,
      payload: sanitizeWebhookPayload(entry.payload) as JsonObject,
      schema: entry.schema,
      schemaVersion: version
    }
  };
}
