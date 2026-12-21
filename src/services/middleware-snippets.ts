import type { ResourceDraft } from "@/services/resource-creation";
import type { JsonValue } from "@/services/api/schemas";
import { prettyJson } from "@/components/resources/schema-utils";


export type MiddlewareFramework = "express" | "fastify" | "nextjs" | "curl" | "javascript";

function getResourceMetadata(draft: ResourceDraft): string {
  const metadata: Record<string, JsonValue> = {
    metadataVersion: 1,
    resource: {
      amount: draft.amount || "0.05",
      assetCode: draft.assetCode || "USDC",
      assetIssuer: draft.assetIssuer || "",
      description: draft.description,
      extensions: draft.extensions || {},
      inputSchema: draft.inputSchema || { type: "object", properties: {} },
      name: draft.name,
      network: draft.network || "stellar:testnet",
      outputSchema: draft.outputSchema || { type: "object", properties: {} },
      payTo: draft.payTo || "",
      routeTemplate: draft.routeTemplate,
      type: draft.type,
      url: draft.url
    }
  };

  return prettyJson(metadata);
}

function toFrameworkRoute(routeTemplate: string) {
  return routeTemplate.replace(/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g, ":$1");
}

function toAtomicAmount(amount: string, decimals = 7) {
  const [whole = "0", fraction = ""] = amount.split(".");
  const atomic = `${whole}${fraction.padEnd(decimals, "0").slice(0, decimals)}`.replace(/^0+/, "");
  return atomic.length === 0 ? "1" : atomic;
}

export function generateExpressSnippet(draft: ResourceDraft): string {
  const resourceMetadata = getResourceMetadata(draft);
  const routeTemplate = draft.routeTemplate || "/api/resource";
  const frameworkRoute = toFrameworkRoute(routeTemplate);
  const atomicAmount = toAtomicAmount(draft.amount || "0.05");

  return `import express from "express";
import { createExpressPaymentMiddleware, paymentRequirement } from "@lumenbazaar/seller-sdk";

const app = express();

// Resource metadata
const resourceMetadata = ${resourceMetadata};

const requirement = paymentRequirement({
  network: "${draft.network || "stellar:testnet"}",
  assetContractId: "REPLACE_WITH_SEP41_CONTRACT_ID",
  assetCode: "${draft.assetCode || "USDC"}",
  assetIssuer: "${draft.assetIssuer || ""}",
  amount: "${atomicAmount}",
  payTo: "${draft.payTo || ""}",
  maxTimeoutSeconds: 300
});

// Apply payment requirement middleware
app.use("${frameworkRoute}", createExpressPaymentMiddleware(requirement));

// Your resource endpoint
app.get("${frameworkRoute}", (req, res) => {
  // Payment requirement is already enforced by middleware
  // req.payment contains verified payment information
  
  res.json({
    success: true,
    data: {
      // Your resource response
    }
  });
});

app.listen(3000, () => {
  console.log("Server running on port 3000");
});`;
}

export function generateFastifySnippet(draft: ResourceDraft): string {
  const resourceMetadata = getResourceMetadata(draft);
  const routeTemplate = draft.routeTemplate || "/api/resource";
  const frameworkRoute = toFrameworkRoute(routeTemplate);
  const atomicAmount = toAtomicAmount(draft.amount || "0.05");

  return `import Fastify from "fastify";
import { createFastifyPaymentMiddleware, paymentRequirement } from "@lumenbazaar/seller-sdk";

const fastify = Fastify({ logger: true });

// Resource metadata
const resourceMetadata = ${resourceMetadata};

const requirement = paymentRequirement({
  network: "${draft.network || "stellar:testnet"}",
  assetContractId: "REPLACE_WITH_SEP41_CONTRACT_ID",
  assetCode: "${draft.assetCode || "USDC"}",
  assetIssuer: "${draft.assetIssuer || ""}",
  amount: "${atomicAmount}",
  payTo: "${draft.payTo || ""}",
  maxTimeoutSeconds: 300
});

await fastify.register(createFastifyPaymentMiddleware(requirement));

// Register payment requirement hook
fastify.addHook("preHandler", async (request, reply) => {
  if (request.url.startsWith("${routeTemplate.split("{")[0]}")) {
    await fastify.lumenBazaar.requirePayment(request, reply);
  }
});

// Your resource endpoint
fastify.get("${frameworkRoute}", async (request, reply) => {
  // Payment requirement is already enforced by hook
  // request.payment contains verified payment information
  
  return {
    success: true,
    data: {
      // Your resource response
    }
  };
});

await fastify.listen({ port: 3000 });
console.log("Server running on http://localhost:3000");`;
}

export function generateNextJsSnippet(draft: ResourceDraft): string {
  const resourceMetadata = getResourceMetadata(draft);
  const atomicAmount = toAtomicAmount(draft.amount || "0.05");

  return `import { NextRequest, NextResponse } from "next/server";
import { createNextPaymentResponse, paymentRequirement } from "@lumenbazaar/seller-sdk";

// Resource metadata
const resourceMetadata = ${resourceMetadata};

const requirement = paymentRequirement({
  network: "${draft.network || "stellar:testnet"}",
  assetContractId: "REPLACE_WITH_SEP41_CONTRACT_ID",
  assetCode: "${draft.assetCode || "USDC"}",
  assetIssuer: "${draft.assetIssuer || ""}",
  amount: "${atomicAmount}",
  payTo: "${draft.payTo || ""}",
  maxTimeoutSeconds: 300
});

// Export as API route handler
export async function GET(request: NextRequest) {
  try {
    if (!request.headers.get("PAYMENT-SIGNATURE")) {
      return createNextPaymentResponse(requirement, {
        url: "${draft.url || "https://seller.example/resource"}",
        description: ${JSON.stringify(draft.description || "Paid resource")}
      });
    }

    // Verify PAYMENT-SIGNATURE with the facilitator before returning paid data.
    return NextResponse.json({
      success: true,
      data: {
        // Your resource response
      }
    });
  } catch (error) {
    return NextResponse.json(
      { error: { code: "INTERNAL_ERROR", message: "Internal server error" } },
      { status: 500 }
    );
  }
}

// Export Edge config for optimal performance
export const config = {
  runtime: "nodejs"
};`;
}

export function generateCurlSnippet(draft: ResourceDraft): string {
  const url = draft.url || "https://example.com";
  const routeTemplate = draft.routeTemplate || "/";
  const resolvedUrl = `${url.replace(/\/+$/, "")}${routeTemplate.startsWith("/") ? routeTemplate : `/${routeTemplate}`}`.replace(/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g, "$1_VALUE");

  return `curl -X GET "${resolvedUrl}" \
  -H "Accept: application/json" \
  -H "PAYMENT-SIGNATURE: REPLACE_WITH_PAYMENT_SIGNATURE"`;
}

export function generateJavaScriptSnippet(draft: ResourceDraft): string {
  const url = draft.url || "https://example.com";
  const routeTemplate = draft.routeTemplate || "/";
  const resolvedUrl = `${url.replace(/\/+$/, "")}${routeTemplate.startsWith("/") ? routeTemplate : `/${routeTemplate}`}`.replace(/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g, "$1_VALUE");

  return `const response = await fetch("${resolvedUrl}", {
  method: "GET",
  headers: {
    "Accept": "application/json",
    "PAYMENT-SIGNATURE": "REPLACE_WITH_PAYMENT_SIGNATURE"
  }
});

const data = await response.json();
console.log(data);`;
}

export function generateSnippet(framework: MiddlewareFramework, draft: ResourceDraft): string {
  switch (framework) {
    case "express":
      return generateExpressSnippet(draft);
    case "fastify":
      return generateFastifySnippet(draft);
    case "nextjs":
      return generateNextJsSnippet(draft);
    case "curl":
      return generateCurlSnippet(draft);
    case "javascript":
      return generateJavaScriptSnippet(draft);
  }
}
