"use client";

import { Download } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { redactSecretMaterial } from "@/services/x402/challenge";
import type { PaidResourceResponse } from "@/services/x402/paid-flow";

/**
 * Shows a paid response only through the renderer its verified media type
 * allows. JSON and plain text are rendered as escaped text in a `<pre>`;
 * everything else, including HTML, SVG, XML, binary, and unknown types, is
 * offered as a download of the raw bytes saved as `application/octet-stream`,
 * so the browser never interprets it.
 */
export function PaidResponseView({ response }: { response: PaidResourceResponse }) {
  const { media } = response;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold text-slate-950">Paid response</h3>
        <Badge tone={media.warnings.length > 0 ? "warning" : "neutral"}>
          {media.received ?? "No media type"}
        </Badge>
        {media.declared !== undefined ? (
          <span className="break-all text-xs text-slate-500">Declared {media.declared}</span>
        ) : null}
      </div>
      {media.warnings.length > 0 ? (
        <ul
          className="mt-2 space-y-1 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
          role="alert"
        >
          {media.warnings.map((warning) => (
            <li className="break-words" key={warning.code}>
              {warning.message}
            </li>
          ))}
        </ul>
      ) : null}
      {media.renderer === "download" ? (
        <DownloadFallback response={response} />
      ) : (
        <>
          <pre
            className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-md bg-slate-950 p-4 text-xs leading-5 text-white"
            tabIndex={0}
          >
            {redactSecretMaterial(formatBody(response.body))}
          </pre>
          {response.truncated ? (
            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-600">
              <span>
                Showing the first part of a {response.byteLength.toLocaleString()} byte response.
              </span>
              <DownloadButton response={response} />
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

function DownloadFallback({ response }: { response: PaidResourceResponse }) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-3 rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
      <span>
        This response is not displayed. Its {response.byteLength.toLocaleString()} bytes can be
        saved as an inert file.
      </span>
      <DownloadButton response={response} />
    </div>
  );
}

function DownloadButton({ response }: { response: PaidResourceResponse }) {
  const bytes = response.bytes;
  if (bytes === undefined) {
    return <span className="text-xs text-slate-500">The response is too large to download.</span>;
  }

  function download() {
    if (bytes === undefined) return;
    // A generic binary type and a download attribute keep the browser from
    // rendering the content, whatever the server claimed it was.
    const blob = new Blob([bytes.slice()], { type: "application/octet-stream" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "paid-response.bin";
    anchor.rel = "noopener";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  return (
    <Button className="h-8 px-2 text-xs" onClick={download} type="button" variant="secondary">
      <Download aria-hidden="true" className="h-4 w-4" />
      Download raw response
    </Button>
  );
}

function formatBody(value: unknown) {
  return typeof value === "string" ? value : JSON.stringify(value, null, 2);
}
