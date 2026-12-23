"use client";

import { AlertCircle, CheckCircle2, AlertTriangle, Loader } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { formatSchemaLintLocation, lintResourceSchemas } from "@/components/resources/schema-utils";
import { apiClient } from "@/services/api/client";
import {
  REACHABILITY_RESULT_TTL_MS,
  RESOURCE_PUBLISH_OMITTED_FIELDS,
  RESOURCE_PUBLISH_PUBLIC_FIELDS,
  assessReachabilityResult,
  buildResourcePublishPayload,
  reachabilityPayloadSignature,
  type ResourceDraft
} from "@/services/resource-creation";
import type { EndpointReachabilityResult, ResourceValidationResult } from "@/services/api/schemas";

import { useSellerSession } from "./seller-session-provider";

type ResourceWizardPublishProps = {
  draft: ResourceDraft;
  onPrev: () => void;
  onPublish?: () => void;
  sellerId: string;
  isLoading?: boolean;
};

export function ResourceWizardPublish({
  draft,
  onPrev,
  onPublish,
  sellerId,
  isLoading = false
}: ResourceWizardPublishProps) {
  const { canMutate } = useSellerSession();
  const [validationResult, setValidationResult] = useState<ResourceValidationResult | null>(null);
  const [validating, setValidating] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [reachability, setReachability] = useState<{
    result: EndpointReachabilityResult;
    signature: string;
  } | null>(null);
  const [checkingReachability, setCheckingReachability] = useState(false);
  const [reachabilityError, setReachabilityError] = useState<string | null>(null);
  const [clock, setClock] = useState(() => Date.now());

  // The preview and every request read this one normalized payload, so what a
  // seller reviews is exactly what validation and publish receive.
  const payload = useMemo(() => {
    try {
      return buildResourcePublishPayload(draft, sellerId);
    } catch {
      return null;
    }
  }, [draft, sellerId]);

  const lintFindings = useMemo(
    () =>
      lintResourceSchemas(
        draft.inputSchema ?? { properties: {}, type: "object" },
        draft.outputSchema ?? { properties: {}, type: "object" }
      ),
    [draft.inputSchema, draft.outputSchema]
  );
  const lintErrors = lintFindings.filter((finding) => finding.severity === "error");
  const lintWarnings = lintFindings.filter((finding) => finding.severity === "warning");

  // Validate the exact payload shown in the preview.
  useEffect(() => {
    async function validate() {
      if (payload === null) {
        setError("Resource is incomplete. Please review all required fields.");
        return;
      }

      setValidating(true);
      setError(null);
      setValidationResult(null);

      try {
        const result = await apiClient.validateResource(payload);

        setValidationResult(result);
      } catch (err) {
        const message = err instanceof Error ? err.message : "Validation failed";
        setError(message);
        setValidationResult({
          valid: false,
          errors: [{ field: "general", message }],
          warnings: []
        });
      } finally {
        setValidating(false);
      }
    }

    validate();
  }, [payload]);

  const payloadSignature = useMemo(
    () => (payload === null ? null : reachabilityPayloadSignature(payload)),
    [payload]
  );
  const reachabilityAssessment =
    reachability === null ? null : assessReachabilityResult(reachability.result, clock);
  const reachabilityMatches =
    reachability !== null &&
    payloadSignature !== null &&
    reachability.signature === payloadSignature;
  const reachabilityExpired = reachability !== null && reachabilityAssessment?.expired === true;
  const reachabilityStale = reachability !== null && !reachabilityMatches;
  const reachabilityBlocksPublish =
    reachabilityAssessment !== null && reachabilityMatches && reachabilityAssessment.blocksPublish;
  const mustRecheckReachability =
    reachability !== null &&
    (reachabilityExpired || reachabilityStale || reachabilityBlocksPublish);

  useEffect(() => {
    if (reachability === null) {
      return;
    }

    const timer = window.setInterval(() => setClock(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [reachability]);

  async function handleCheckReachability() {
    if (payload === null) {
      setReachabilityError("Complete the required publish fields before checking reachability.");
      return;
    }

    setCheckingReachability(true);
    setReachabilityError(null);
    setClock(Date.now());

    try {
      const result = await apiClient.checkResourceReachability({
        network: payload.network,
        routeTemplate: payload.routeTemplate,
        type: payload.type,
        url: payload.url
      });

      setReachability({ result, signature: reachabilityPayloadSignature(payload) });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Reachability check failed";
      setReachabilityError(message);
    } finally {
      setCheckingReachability(false);
    }
  }

  async function handlePublish() {
    if (payload === null) {
      setError("Resource is incomplete. Please fix errors before publishing.");
      return;
    }

    if (lintErrors.length > 0) {
      setError("Blocking schema errors must be fixed before publishing.");
      return;
    }

    if (!validationResult?.valid) {
      setError("Resource validation failed. Please fix errors before publishing.");
      return;
    }

    if (mustRecheckReachability) {
      setError(
        reachabilityBlocksPublish
          ? "The endpoint reachability check found a blocking failure. Fix it and re-run the check."
          : "The endpoint reachability result is stale. Run the check again before publishing."
      );
      return;
    }

    setPublishing(true);
    setError(null);

    try {
      await apiClient.createResource(payload);

      setSuccess(true);
      onPublish?.();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Publication failed";
      setError(message);
    } finally {
      setPublishing(false);
    }
  }

  if (success) {
    return (
      <Card>
        <CardBody className="space-y-6 py-12">
          <div className="text-center">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-green-100">
              <CheckCircle2 className="h-8 w-8 text-green-600" />
            </div>
            <h2 className="text-2xl font-bold text-slate-950">Resource published</h2>
            <p className="mt-2 text-slate-600">
              Your resource has been successfully published to the catalog and is now available for
              buyers.
            </p>
          </div>

          <div className="rounded-lg border border-green-200 bg-green-50 p-4">
            <p className="text-sm font-medium text-green-900">What&apos;s next?</p>
            <ul className="mt-2 space-y-1 text-sm text-green-800">
              <li>• Your resource is being indexed and will appear in search results</li>
              <li>• Buyers can now discover and test your resource</li>
              <li>• Payments will be processed through the Stellar network</li>
              <li>• View your resources on the seller dashboard</li>
            </ul>
          </div>
        </CardBody>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div>
            <h2 className="text-lg font-semibold text-slate-950">Validate and publish</h2>
            <p className="mt-1 text-sm text-slate-600">
              Review validation results and publish your resource to the catalog.
            </p>
          </div>
        </CardHeader>
        <CardBody className="space-y-6">
          {/* Validation Status */}
          <div>
            <div className="mb-4 flex items-center justify-between">
              <p className="font-medium text-slate-700">Validation status</p>
              {validating && (
                <div className="flex items-center gap-2">
                  <Loader className="h-4 w-4 animate-spin text-teal-600" />
                  <span className="text-xs text-slate-500">Validating...</span>
                </div>
              )}
            </div>

            {validationResult && (
              <div
                className={`rounded-lg border p-4 ${
                  validationResult.valid
                    ? "border-green-200 bg-green-50"
                    : "border-red-200 bg-red-50"
                }`}
              >
                <div className="flex items-start gap-3">
                  {validationResult.valid ? (
                    <CheckCircle2 className="h-5 w-5 flex-shrink-0 text-green-600" />
                  ) : (
                    <AlertCircle className="h-5 w-5 flex-shrink-0 text-red-600" />
                  )}
                  <div className="flex-1">
                    <p
                      className={`font-medium ${
                        validationResult.valid ? "text-green-900" : "text-red-900"
                      }`}
                    >
                      {validationResult.valid
                        ? "Resource is valid and ready to publish"
                        : "Resource validation failed"}
                    </p>
                    {validationResult.errors && validationResult.errors.length > 0 && (
                      <div className="mt-2 space-y-1">
                        {validationResult.errors.map((error, idx) => (
                          <p key={idx} className="text-xs text-red-800">
                            <span className="font-medium">{error.field}:</span> {error.message}
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Local schema lint feedback */}
          {lintErrors.length > 0 ? (
            <div className="rounded-lg border border-red-200 bg-red-50 p-4" role="alert">
              <p className="font-medium text-red-900">Blocking schema errors</p>
              <div className="mt-2 space-y-1">
                {lintErrors.map((finding, idx) => (
                  <p className="text-xs text-red-800" key={idx}>
                    <span className="font-mono">{formatSchemaLintLocation(finding)}</span>{" "}
                    <span className="font-medium">[{finding.rule}]</span> {finding.message}
                  </p>
                ))}
              </div>
            </div>
          ) : null}
          {lintWarnings.length > 0 ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
              <p className="font-medium text-amber-900">Schema warnings</p>
              <div className="mt-2 space-y-1">
                {lintWarnings.map((finding, idx) => (
                  <p className="text-xs text-amber-800" key={idx}>
                    <span className="font-mono">{formatSchemaLintLocation(finding)}</span>{" "}
                    <span className="font-medium">[{finding.rule}]</span> {finding.message}
                  </p>
                ))}
              </div>
            </div>
          ) : null}

          {/* Warnings */}
          {validationResult?.warnings && validationResult.warnings.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-5 w-5 flex-shrink-0 text-amber-600" />
                <div>
                  <p className="font-medium text-amber-900">Warnings</p>
                  <div className="mt-2 space-y-1">
                    {validationResult.warnings.map((warning, idx) => (
                      <p key={idx} className="text-xs text-amber-800">
                        <span className="font-medium">{warning.field}:</span> {warning.message}
                      </p>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Pre-publish endpoint reachability (opt-in safe probe) */}
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="text-sm font-medium text-slate-700">Endpoint reachability</p>
                <p className="mt-1 text-xs text-slate-500">
                  Opt-in check. The backend safely probes the public endpoint. No credentials are
                  sent from the browser and nothing is published.
                </p>
              </div>
              <Button
                disabled={!canMutate || payload === null || checkingReachability || validating}
                onClick={() => void handleCheckReachability()}
                type="button"
                variant="secondary"
              >
                {checkingReachability ? "Checking..." : "Check endpoint reachability"}
              </Button>
            </div>

            {reachabilityError ? (
              <p className="mt-3 text-xs text-red-700" role="alert">
                {reachabilityError}
              </p>
            ) : null}

            {reachability !== null && reachabilityAssessment !== null ? (
              <div className="mt-3 space-y-2" role="status" aria-live="polite">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={reachabilityTone(reachabilityAssessment.classification)}>
                    {reachabilityAssessment.classificationLabel}
                  </Badge>
                  <span className="text-xs text-slate-600">
                    Reason code:{" "}
                    <span className="font-mono">{reachabilityAssessment.reasonCode}</span>
                  </span>
                </div>
                <p className="text-xs text-slate-600">
                  Checked at {new Date(reachability.result.checkedAt).toLocaleString()}.{" "}
                  {reachabilityAssessment.fresh
                    ? `Valid for ${Math.max(1, Math.ceil((REACHABILITY_RESULT_TTL_MS - (clock - Date.parse(reachability.result.checkedAt))) / 60_000))} more minute(s).`
                    : "Result expired. Run the check again."}
                </p>
                {reachabilityStale ? (
                  <p className="text-xs text-amber-700">
                    Endpoint details changed after this check. Run the check again.
                  </p>
                ) : null}
                <p className="text-xs text-slate-600">{reachabilityAssessment.guidance}</p>
                {mustRecheckReachability ? (
                  <p className="text-xs font-medium text-red-700">
                    Publishing is blocked until a fresh check passes.
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Error Message */}
          {error && !validationResult && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-4">
              <div className="flex items-start gap-3">
                <AlertCircle className="h-5 w-5 flex-shrink-0 text-red-600" />
                <div>
                  <p className="font-medium text-red-900">Error</p>
                  <p className="mt-1 text-xs text-red-800">{error}</p>
                </div>
              </div>
            </div>
          )}

          {/* Read-only preview of the exact payload that publish submits. */}
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <p className="text-sm font-medium text-slate-700">Publish preview</p>
            <p className="mt-1 text-xs text-slate-500">
              Read-only view of the exact normalized metadata that becomes public on submit.
            </p>
            {payload === null ? (
              <p className="mt-3 text-xs text-red-700">
                Preview appears once every required publish field is valid.
              </p>
            ) : (
              <>
                <dl className="mt-3 grid gap-3 text-xs md:grid-cols-2">
                  {RESOURCE_PUBLISH_PUBLIC_FIELDS.map((field) => (
                    <div
                      className={
                        field === "description" ||
                        field === "inputSchema" ||
                        field === "outputSchema"
                          ? "md:col-span-2"
                          : undefined
                      }
                      key={field}
                    >
                      <dt className="font-medium text-slate-700">{publishFieldLabels[field]}</dt>
                      <dd className="mt-1 break-words text-slate-600">
                        {formatPreviewValue(payload[field])}
                      </dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-3 text-xs text-slate-500">
                  Not submitted: {RESOURCE_PUBLISH_OMITTED_FIELDS.join(", ")} (local draft
                  bookkeeping only).
                </p>
              </>
            )}
          </div>
        </CardBody>
      </Card>

      {/* Navigation */}
      <Card className="p-6">
        <div className="flex items-center justify-between">
          <div className="text-xs text-slate-500">
            {canMutate
              ? validationResult?.valid
                ? "Ready to publish"
                : "Validation pending"
              : "Re-authenticate to publish. Your draft is preserved."}
          </div>
          <div className="flex gap-2">
            <Button
              onClick={onPrev}
              variant="secondary"
              disabled={publishing || validating}
              type="button"
            >
              ← Back
            </Button>
            <Button
              onClick={handlePublish}
              disabled={
                !canMutate ||
                payload === null ||
                lintErrors.length > 0 ||
                !validationResult?.valid ||
                publishing ||
                validating ||
                checkingReachability ||
                mustRecheckReachability ||
                isLoading ||
                success
              }
              type="button"
            >
              {publishing ? "Publishing..." : "Publish resource"}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}

function reachabilityTone(
  classification: ReturnType<typeof assessReachabilityResult>["classification"]
): "success" | "warning" | "danger" | "neutral" {
  if (classification === "reachable") return "success";
  if (classification === "transient_failure") return "warning";
  if (classification === "policy_failure" || classification === "tls_failure") return "danger";
  return "neutral";
}

const publishFieldLabels: Record<(typeof RESOURCE_PUBLISH_PUBLIC_FIELDS)[number], string> = {
  amount: "Amount",
  assetCode: "Asset code",
  assetIssuer: "Asset issuer",
  description: "Description",
  extensions: "Extensions",
  inputSchema: "Input schema",
  name: "Name",
  network: "Network",
  outputSchema: "Output schema",
  payTo: "Pay to",
  routeTemplate: "Route template",
  sellerId: "Seller ID",
  type: "Type",
  url: "URL"
};

function formatPreviewValue(value: unknown): string {
  if (value === undefined || value === null || value === "") {
    return "Not included";
  }

  if (typeof value === "object") {
    return JSON.stringify(value);
  }

  return String(value);
}
