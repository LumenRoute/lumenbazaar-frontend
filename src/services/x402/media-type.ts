/**
 * Media type verification for paid resource responses.
 *
 * A paid response is only handed to a renderer that is compatible with the
 * media type it was received with, and only when that type agrees with what
 * the resource declared in its payment challenge (`resource.mimeType`) and
 * what the request asked for (`Accept`). Anything else falls back to a
 * download of the raw bytes, which the browser never interprets.
 */

/** Longest paid response text shown inline, in UTF-16 code units. */
export const PAID_RESPONSE_TEXT_LIMIT = 64 * 1024;

/** How a paid response may be presented. */
export type PaidResponseRenderer = "json" | "text" | "download";

export type ParsedMediaType = {
  /** `type/subtype` in lower case, without parameters. */
  essence: string;
  parameters: Readonly<Record<string, string>>;
  /** Structured syntax suffix such as `json` in `application/problem+json`. */
  suffix?: string;
  subtype: string;
  type: string;
};

export type MediaTypeWarningCode =
  | "missing_content_type"
  | "malformed_content_type"
  | "declared_mismatch"
  | "not_accepted"
  | "unsupported_charset"
  | "undecodable_body";

export type MediaTypeWarning = {
  code: MediaTypeWarningCode;
  message: string;
};

export type PaidResponseMediaCheck = {
  declared?: string;
  received?: string;
  renderer: PaidResponseRenderer;
  warnings: MediaTypeWarning[];
};

const token = /^[!#$%&'*+.^_`|~0-9a-z-]+$/;

/**
 * Parses a Content-Type style value (RFC 9110). Returns `undefined` for a
 * missing or malformed value. Type, subtype, and parameter names are case
 * insensitive and are lower-cased; quoted parameter values are unquoted.
 */
export function parseMediaType(value: string | null | undefined): ParsedMediaType | undefined {
  if (value === null || value === undefined) return undefined;
  const [rawEssence = "", ...rawParameters] = value.split(";");
  const essence = rawEssence.trim().toLowerCase();
  const [type = "", subtype = "", ...extra] = essence.split("/");
  if (extra.length > 0 || !token.test(type) || !token.test(subtype)) return undefined;

  const parameters: Record<string, string> = {};
  for (const rawParameter of rawParameters) {
    const separator = rawParameter.indexOf("=");
    if (separator <= 0) continue;
    const name = rawParameter.slice(0, separator).trim().toLowerCase();
    let parameterValue = rawParameter.slice(separator + 1).trim();
    if (
      parameterValue.length >= 2 &&
      parameterValue.startsWith('"') &&
      parameterValue.endsWith('"')
    ) {
      parameterValue = parameterValue.slice(1, -1).replace(/\\(.)/g, "$1");
    }
    if (token.test(name) && !(name in parameters)) parameters[name] = parameterValue;
  }

  const plus = subtype.lastIndexOf("+");
  return {
    essence: `${type}/${subtype}`,
    parameters,
    ...(plus > 0 && plus < subtype.length - 1 ? { suffix: subtype.slice(plus + 1) } : {}),
    subtype,
    type
  };
}

/**
 * Picks the only renderer allowed to read a media type. JSON covers
 * `application/json` and every `+json` structured suffix. Text covers
 * `text/plain` and `text/csv` only: markup types such as `text/html`,
 * `image/svg+xml`, and XML are never rendered, even as text.
 */
export function rendererForMediaType(mediaType: ParsedMediaType | undefined): PaidResponseRenderer {
  if (mediaType === undefined) return "download";
  if (mediaType.essence === "application/json" || mediaType.suffix === "json") return "json";
  if (mediaType.essence === "text/plain" || mediaType.essence === "text/csv") return "text";
  return "download";
}

/**
 * Compares the received Content-Type with the declared resource media type
 * and the request's Accept header, and selects a renderer. Any disagreement
 * produces a warning; a disagreement about which renderer applies, a missing
 * or malformed header, or an unsupported charset fails closed to download.
 */
export function verifyPaidResponseMediaType(input: {
  accept?: string | null;
  declared?: string | null;
  received?: string | null;
}): PaidResponseMediaCheck {
  const warnings: MediaTypeWarning[] = [];
  const received = parseMediaType(input.received);
  const declared = parseMediaType(input.declared);
  const declaredLabel = declared?.essence ?? normalizedLabel(input.declared);

  if (input.received === null || input.received === undefined || input.received.trim() === "") {
    warnings.push({
      code: "missing_content_type",
      message: "The paid response has no Content-Type header, so it is offered as a download only."
    });
  } else if (received === undefined) {
    warnings.push({
      code: "malformed_content_type",
      message:
        "The paid response has a malformed Content-Type header, so it is offered as a download only."
    });
  }

  let renderer = rendererForMediaType(received);

  if (received !== undefined && declaredLabel !== undefined) {
    if (declared === undefined || declared.essence !== received.essence) {
      warnings.push({
        code: "declared_mismatch",
        message: `The resource declared ${declaredLabel} but responded with ${received.essence}.`
      });
      if (declared === undefined || rendererForMediaType(declared) !== renderer) {
        renderer = "download";
      }
    }
  }

  if (received !== undefined && !isAccepted(received, input.accept)) {
    warnings.push({
      code: "not_accepted",
      message: `The request accepted ${input.accept?.trim()} but the response is ${received.essence}.`
    });
  }

  const charset = received?.parameters.charset?.toLowerCase();
  if (
    renderer !== "download" &&
    charset !== undefined &&
    charset !== "utf-8" &&
    charset !== "utf8"
  ) {
    warnings.push({
      code: "unsupported_charset",
      message: `The paid response uses the ${charset} charset, so it is offered as a download only.`
    });
    renderer = "download";
  }

  return {
    ...(declaredLabel === undefined ? {} : { declared: declaredLabel }),
    ...(received === undefined ? {} : { received: received.essence }),
    renderer,
    warnings
  };
}

function normalizedLabel(value: string | null | undefined) {
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed === "" ? undefined : trimmed.slice(0, 120);
}

/** True when no Accept header was sent or one of its ranges matches. */
function isAccepted(received: ParsedMediaType, accept: string | null | undefined) {
  if (accept === null || accept === undefined || accept.trim() === "") return true;
  return accept.split(",").some((range) => {
    const parsed = parseMediaRange(range);
    if (parsed === undefined || parsed.quality === 0) return false;
    if (parsed.type === "*" && parsed.subtype === "*") return true;
    if (parsed.type !== received.type) return false;
    return parsed.subtype === "*" || parsed.subtype === received.subtype;
  });
}

function parseMediaRange(range: string) {
  const [rawEssence = "", ...rawParameters] = range.split(";");
  const [type = "", subtype = "", ...extra] = rawEssence.trim().toLowerCase().split("/");
  if (extra.length > 0 || type === "" || subtype === "") return undefined;
  if (type === "*" && subtype !== "*") return undefined;
  let quality = 1;
  for (const rawParameter of rawParameters) {
    const [name = "", value = ""] = rawParameter.split("=");
    if (name.trim().toLowerCase() === "q") {
      const parsed = Number(value.trim());
      quality = Number.isFinite(parsed) ? parsed : 1;
    }
  }
  return { quality, subtype, type };
}
