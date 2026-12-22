import { ExternalLink } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { BidiText, DirectionalControlNotice } from "@/components/ui/bidi-text";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ExpandableText, InvisibleCharacterNotice } from "@/components/ui/expandable-text";
import { METADATA_DISPLAY_LIMITS } from "@/lib/display-limits";
import type { Receipt, Resource, ResourceAvailabilityHistory, Seller } from "@/services/api/schemas";
import { useState } from "react";
import { generateCurlSnippet, generateJavaScriptSnippet } from "@/services/middleware-snippets";
import { saveSavedResourceSnapshot, type SavedResourceSnapshot } from "@/services/bookmarks";
import { resourceHealth } from "@/services/resource-health";
import { DetailField } from "./detail-field";
import { ResourceHealthPanel } from "./resource-health";
import { ResourceAvailabilityChart } from "./resource-availability-chart";

type ResourceDetailSummaryProps = {
  availabilityHistory?: ResourceAvailabilityHistory;
  receipts: Receipt[];
  resource: Resource;
  seller?: Seller;
  source: "api" | "demo";
  changeSummary?: {
    priceChanged: boolean;
    assetChanged: boolean;
    endpointChanged: boolean;
    schemaChanged: boolean;
    availabilityChanged: boolean;
    hasChanges: boolean;
    baseline: SavedResourceSnapshot;
};
};

export function ResourceDetailSummary({
  availabilityHistory,
  receipts,
  resource,
  seller,
  source,
  changeSummary: initialChangeSummary
}: ResourceDetailSummaryProps) {
  const [changeSummary, setChangeSummary] = useState(initialChangeSummary);

  const handleDismissChanges = () => {
    const currentSnap: SavedResourceSnapshot = {
      price: resource.amount,
      asset: `${resource.assetCode}:${resource.assetIssuer}`,
      endpoint: resource.url,
      schema: JSON.stringify({ inputSchema: resource.inputSchema, outputSchema: resource.outputSchema }),
      availability: resourceHealth(resource).availability.label,
      capturedAt: Date.now()
    };
    saveSavedResourceSnapshot(resource.id, currentSnap);
    setChangeSummary(undefined);
  };

  return (
    <div className="space-y-5">
      {changeSummary?.hasChanges && (
        <Card className="border-amber-300 bg-amber-50">
          <CardHeader>
            <h2 className="text-lg font-semibold text-amber-900">Changes since your last visit</h2>
            <p className="mt-1 text-sm text-amber-800">
              This saved resource has been updated by the seller since you last viewed it.
            </p>
          </CardHeader>
          <CardBody className="space-y-3">
            <ul className="list-disc pl-5 text-sm text-amber-900 space-y-1">
              {changeSummary.priceChanged && (
                <li>Price changed: {changeSummary.baseline.price} → {resource.amount}</li>
              )}
              {changeSummary.assetChanged && (
                <li>Asset changed: <BidiText inspect>{changeSummary.baseline.asset}</BidiText> →{" "}
                  <BidiText inspect>{`${resource.assetCode}:${resource.assetIssuer}`}</BidiText></li>
              )}
              {changeSummary.endpointChanged && (
                <li>Endpoint URL changed: <BidiText inspect>{changeSummary.baseline.endpoint}</BidiText> →{" "}
                  <BidiText inspect>{resource.url}</BidiText></li>
              )}
              {changeSummary.schemaChanged && (
                <li>Schema updated</li>
              )}
              {changeSummary.availabilityChanged && (
                <li>Availability changed: {changeSummary.baseline.availability} → {resourceHealth(resource).availability.label}</li>
              )}
            </ul>
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={handleDismissChanges}
                className="rounded bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white shadow hover:bg-amber-700"
              >
                Dismiss or Replace Baseline
              </button>
            </div>
          </CardBody>
        </Card>
      )}
      <div className="flex flex-wrap gap-2">
        <Badge tone={source === "api" ? "success" : "warning"}>
          {source === "api" ? "API data" : "Demo data"}
        </Badge>
        <Badge tone={resource.status === "active" ? "success" : "neutral"}>{resource.status}</Badge>
        <Badge tone={resource.type === "http" ? "info" : "neutral"}>{resource.type}</Badge>
      </div>

      <Card>
        <CardHeader>
          <ExpandableText
            as="h2"
            className="text-lg font-semibold text-slate-950"
            inspect
            label="resource name"
            limit={METADATA_DISPLAY_LIMITS.name}
            value={resource.name}
          />
          <DirectionalControlNotice label="Resource name" value={resource.name} />
          <InvisibleCharacterNotice label="Resource name" value={resource.name} />
          <ExpandableText
            as="p"
            className="mt-2 text-sm leading-6 text-slate-600"
            inspect
            label="description"
            limit={METADATA_DISPLAY_LIMITS.description}
            value={resource.description}
          />
          <DirectionalControlNotice label="Description" value={resource.description} />
          <InvisibleCharacterNotice label="Description" value={resource.description} />
        </CardHeader>
        <CardBody className="grid gap-4 text-sm md:grid-cols-2 xl:grid-cols-3">
          <Field label="Seller" value={seller?.domain ?? resource.sellerId} />
          <Field label="Endpoint URL" value={resource.url} wrap />
          <Field label="Route template" value={resource.routeTemplate} wrap />
          <Field label="Network" value={resource.network} />
          <Field label="Pay to" value={resource.payTo} wrap />
          <Field label="Status" value={resource.status} />
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="text-lg font-semibold text-slate-950">Availability and freshness</h2>
        </CardHeader>
        <CardBody className="space-y-6">
          <ResourceHealthPanel resource={resource} />
          <ResourceAvailabilityChart availabilityHistory={availabilityHistory} />
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="text-lg font-semibold text-slate-950">Payment terms</h2>
        </CardHeader>
        <CardBody className="grid gap-4 text-sm md:grid-cols-2 xl:grid-cols-4">
          <Field label="Scheme" value="exact" />
          <Field label="Asset" value={`${resource.assetCode}:${resource.assetIssuer}`} wrap />
          <Field label="Amount" value={resource.amount} />
          <Field label="Recipient" value={resource.payTo} wrap />
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="text-lg font-semibold text-slate-950">Invocation Snippets</h2>
          <p className="mt-1 text-sm text-slate-600">Safe starter snippets derived from the published resource contract with placeholder credentials.</p>
        </CardHeader>
        <CardBody className="space-y-4">
          {resource.type === "http" ? (
            <div className="grid gap-4">
              <div>
                <h3 className="text-sm font-medium text-slate-900 mb-1">cURL</h3>
                <DetailField field={{ id: "curl-snippet", label: "cURL invocation snippet", value: generateCurlSnippet({ name: resource.name, description: resource.description, type: resource.type, url: resource.url, routeTemplate: resource.routeTemplate, network: resource.network, assetCode: resource.assetCode, assetIssuer: resource.assetIssuer, amount: resource.amount, payTo: resource.payTo, inputSchema: resource.inputSchema, outputSchema: resource.outputSchema, extensions: resource.extensions, createdAt: "", updatedAt: "", status: "draft" }) }}>
                  <pre className="overflow-x-auto rounded bg-slate-900 p-3 text-xs text-slate-100 font-mono">
                    <BidiText inspect>{generateCurlSnippet({ name: resource.name, description: resource.description, type: resource.type, url: resource.url, routeTemplate: resource.routeTemplate, network: resource.network, assetCode: resource.assetCode, assetIssuer: resource.assetIssuer, amount: resource.amount, payTo: resource.payTo, inputSchema: resource.inputSchema, outputSchema: resource.outputSchema, extensions: resource.extensions, createdAt: "", updatedAt: "", status: "draft" })}</BidiText>
                  </pre>
                </DetailField>
              </div>
              <div>
                <h3 className="text-sm font-medium text-slate-900 mb-1">JavaScript (Fetch)</h3>
                <DetailField field={{ id: "js-snippet", label: "JavaScript invocation snippet", value: generateJavaScriptSnippet({ name: resource.name, description: resource.description, type: resource.type, url: resource.url, routeTemplate: resource.routeTemplate, network: resource.network, assetCode: resource.assetCode, assetIssuer: resource.assetIssuer, amount: resource.amount, payTo: resource.payTo, inputSchema: resource.inputSchema, outputSchema: resource.outputSchema, extensions: resource.extensions, createdAt: "", updatedAt: "", status: "draft" }) }}>
                  <pre className="overflow-x-auto rounded bg-slate-900 p-3 text-xs text-slate-100 font-mono">
                    <BidiText inspect>{generateJavaScriptSnippet({ name: resource.name, description: resource.description, type: resource.type, url: resource.url, routeTemplate: resource.routeTemplate, network: resource.network, assetCode: resource.assetCode, assetIssuer: resource.assetIssuer, amount: resource.amount, payTo: resource.payTo, inputSchema: resource.inputSchema, outputSchema: resource.outputSchema, extensions: resource.extensions, createdAt: "", updatedAt: "", status: "draft" })}</BidiText>
                  </pre>
                </DetailField>
              </div>
            </div>
          ) : (
            <div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              <p className="font-medium">Invocation snippets are currently limited to HTTP resource types.</p>
              <p className="mt-1 text-xs text-amber-700">Selected resource type ({resource.type}) does not support standard cURL/fetch code generation.</p>
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-950">Public settlement history</h2>
          <Badge tone={receipts.length > 0 ? "success" : "neutral"}>
            {receipts.length} receipts
          </Badge>
        </CardHeader>
        <CardBody className="space-y-3">
          {receipts.length === 0 ? (
            <p className="text-sm text-slate-600">No public settlement receipts are available.</p>
          ) : (
            receipts.map((receipt) => (
              <div
                className="grid gap-3 rounded-md border border-slate-200 bg-slate-50 p-3 text-sm lg:grid-cols-[1fr_1fr_auto]"
                key={receipt.id}
              >
                <span className="break-all font-medium text-slate-900">{receipt.id}</span>
                <span className="break-all text-slate-600">
                  {receipt.transactionHash ?? "No transaction hash"}
                </span>
                <span className="inline-flex items-center gap-2 text-slate-700">
                  <ExternalLink aria-hidden="true" className="h-4 w-4" />
                  Ledger {receipt.ledger ?? "pending"}
                </span>
              </div>
            ))
          )}
        </CardBody>
      </Card>
    </div>
  );
}

function Field({ label, value, wrap = false }: { label: string; value: string; wrap?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="text-slate-500">{label}</p>
      <ExpandableText
        as="p"
        className={
          wrap ? "mt-1 break-all font-medium text-slate-900" : "mt-1 font-medium text-slate-900"
        }
        inspect
        label={label.toLowerCase()}
        limit={METADATA_DISPLAY_LIMITS.url}
        value={value}
      />
      <DirectionalControlNotice label={label} value={value} />
      <InvisibleCharacterNotice label={label} value={value} />
    </div>
  );
}
