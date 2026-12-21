import { useEffect, useState } from "react";
import { AlertCircle, Copy, Check, Inbox, LoaderCircle } from "lucide-react";

import { useMotion } from "@/hooks/motion-context";
import { Button } from "./button";
import { Card, CardBody } from "./card";

/**
 * LoadingState component with motion token support.
 * Shows a spinning loader when motion is enabled, or a static icon when reduced-motion is preferred.
 * The visual intent (indicating loading) is preserved either way.
 */
/**
 * Announces a concise table summary to assistive technology without reading
 * every row again. The summary text should describe filters, row counts,
 * key statuses, and pagination state.
 */
export function ScreenReaderSummary({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <p aria-atomic="true" aria-live="polite" className="sr-only" id={id} role="status">
      {children}
    </p>
  );
}

export function LoadingState({ label = "Loading" }: { label?: string }) {
  const { enableMotion } = useMotion();

  return (
    <Card>
      <CardBody className="flex min-h-32 items-center gap-3 text-slate-600">
        <LoaderCircle
          aria-hidden="true"
          className={`h-5 w-5 text-teal-700 ${enableMotion ? "animate-spin" : ""}`}
        />
        <span>{label}</span>
      </CardBody>
    </Card>
  );
}

export function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <Card>
      <CardBody className="flex min-h-32 items-start gap-3">
        <Inbox aria-hidden="true" className="mt-1 h-5 w-5 text-slate-400" />
        <div>
          <h2 className="text-base font-semibold text-slate-950">{title}</h2>
          <p className="mt-1 text-sm leading-6 text-slate-600">{description}</p>
        </div>
      </CardBody>
    </Card>
  );
}

export function ErrorState({
  code,
  title,
  description,
  onRetry,
  requestId,
  retryDeadline
}: {
  code?: string;
  title: string;
  description: string;
  onRetry?: () => void;
  requestId?: string;
  retryDeadline?: number;
}) {
const [copied, setCopied] = useState(false);

  const handleCopyRequestId = async () => {
    if (!requestId) return;
    try {
      await navigator.clipboard.writeText(requestId);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback or ignore clipboard errors securely
    }
  };

  const [remainingMs, setRemainingMs] = useState<number>(() => {
    if (!retryDeadline) return 0;
    return Math.max(0, retryDeadline - Date.now());
  });

  useEffect(() => {
    if (!retryDeadline) return;

    const update = () => {
      const diff = retryDeadline - Date.now();
      setRemainingMs(Math.max(0, diff));
    };

    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [retryDeadline]);

  const isThrottled = remainingMs > 0;
  const remainingSeconds = Math.ceil(remainingMs / 1000);
  return (
    <div role="alert">
      <Card>
        <CardBody className="flex min-h-32 flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <AlertCircle aria-hidden="true" className="mt-1 h-5 w-5 text-red-600" />
            <div>
              <h2 className="text-base font-semibold text-slate-950">{title}</h2>
              <p className="mt-1 text-sm leading-6 text-slate-600">{description}</p>
              {isThrottled ? (
                <p className="mt-2 text-xs font-medium text-amber-800">
                  Maintenance window active. Retries available in {remainingSeconds}s.
                </p>
              ) : null}
              {code || requestId ? (
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                  {code ? (
                    <span className="rounded border border-red-200 bg-red-50 px-2 py-1 font-medium text-red-700">
                      {code}
                    </span>
                  ) : null}
                  {requestId ? (
                    <div className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2 py-1 font-medium text-slate-600">
                      <span className="break-all">{requestId}</span>
                      <button
                        type="button"
                        onClick={handleCopyRequestId}
                        className="inline-flex items-center gap-1 rounded px-1 py-0.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-400"
                        title="Copy correlation ID"
                        aria-label="Copy correlation ID"
                      >
                        {copied ? (
                          <Check aria-hidden="true" className="h-3 w-3 text-emerald-600" />
                        ) : (
                          <Copy aria-hidden="true" className="h-3 w-3" />
                        )}
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
          {onRetry ? (
            <Button
              type="button"
              variant="secondary"
              disabled={isThrottled}
              onClick={onRetry}
            >
              {isThrottled ? `Retry in ${remainingSeconds}s` : "Retry"}
            </Button>
          ) : null}
        </CardBody>
      </Card>
    </div>
  );
}

export function SchemaCompatibilityBanner({
  status,
  expectedRevision,
  backendRevision,
  onRefresh
}: {
  status: "compatible" | "incompatible" | "unknown";
  expectedRevision?: string;
  backendRevision?: string;
  onRefresh: () => void;
}) {
  if (status === "compatible") {
    return null;
  }

  const isUnknown = status === "unknown";

  return (
    <div
      role="region"
      aria-label="API Schema Compatibility"
      className={`border-b px-4 py-3 text-sm ${isUnknown ? "border-amber-200 bg-amber-50 text-amber-900" : "border-red-200 bg-red-50 text-red-900"}`}
    >
      <div className="mx-auto flex max-w-7xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <AlertCircle
            aria-hidden="true"
            className={`mt-0.5 h-5 w-5 shrink-0 ${isUnknown ? "text-amber-700" : "text-red-700"}`}
          />
          <div>
            <p className="font-semibold">
              {isUnknown ? "Backend API schema revision could not be verified" : "Incompatible backend API schema revision detected"}
            </p>
            <p className="mt-0.5 text-xs opacity-90">
              {isUnknown
                ? `Frontend expects revision ${expectedRevision ?? "0.1.0"}, but the backend revision is unavailable. Safe reads are permitted, but payment and seller actions may be unreliable.`
                : `Frontend expects revision ${expectedRevision ?? "0.1.0"}, but backend reports ${backendRevision ?? "different"}. Payment and seller actions are disabled to prevent transaction errors; safe reads remain available.`}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded border border-current px-2 py-1 text-xs font-medium">
            Status: {status}
          </span>
          <Button
            type="button"
            variant="secondary"
            className="text-xs"
            onClick={onRefresh}
          >
            Safe Refresh / Recheck
          </Button>
        </div>
      </div>
    </div>
  );
}
