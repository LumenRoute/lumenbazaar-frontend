import { describe, expect, it } from "vitest";

import { readPaidResponseBody } from "./paid-flow";
import {
  PAID_RESPONSE_TEXT_LIMIT,
  parseMediaType,
  rendererForMediaType,
  verifyPaidResponseMediaType
} from "./media-type";

const encode = (text: string) => new TextEncoder().encode(text);

describe("paid response media types", () => {
  it("parses parameters, quoting, case, and structured suffixes", () => {
    expect(parseMediaType('Application/Problem+JSON; Charset="UTF-8"; q=1')).toEqual({
      essence: "application/problem+json",
      parameters: { charset: "UTF-8", q: "1" },
      suffix: "json",
      subtype: "problem+json",
      type: "application"
    });
    expect(parseMediaType(undefined)).toBeUndefined();
    expect(parseMediaType("")).toBeUndefined();
    expect(parseMediaType("json")).toBeUndefined();
    expect(parseMediaType("text/html/extra")).toBeUndefined();
  });

  it.each([
    ["application/json", "json"],
    ["application/vnd.api+json", "json"],
    ["application/problem+json; charset=utf-8", "json"],
    ["text/plain; charset=utf-8", "text"],
    ["text/csv", "text"],
    ["text/html", "download"],
    ["image/svg+xml", "download"],
    ["application/xml", "download"],
    ["application/octet-stream", "download"],
    ["image/png", "download"]
  ])("renders %s with the %s renderer", (contentType, renderer) => {
    expect(rendererForMediaType(parseMediaType(contentType))).toBe(renderer);
  });

  it("accepts a matching response with charset parameters", () => {
    expect(
      verifyPaidResponseMediaType({
        accept: "application/json",
        declared: "application/json",
        received: "application/json; charset=utf-8"
      })
    ).toEqual({
      declared: "application/json",
      received: "application/json",
      renderer: "json",
      warnings: []
    });
  });

  it("falls back to download when the header is missing or malformed", () => {
    const missing = verifyPaidResponseMediaType({ declared: "application/json", received: null });
    expect(missing.renderer).toBe("download");
    expect(missing.warnings.map((warning) => warning.code)).toEqual(["missing_content_type"]);

    const malformed = verifyPaidResponseMediaType({ received: "not a type" });
    expect(malformed.renderer).toBe("download");
    expect(malformed.warnings.map((warning) => warning.code)).toEqual(["malformed_content_type"]);
  });

  it("warns on a declared mismatch within the same renderer and keeps that renderer", () => {
    const check = verifyPaidResponseMediaType({
      declared: "application/json",
      received: "application/problem+json"
    });
    expect(check.renderer).toBe("json");
    expect(check.warnings).toEqual([
      {
        code: "declared_mismatch",
        message:
          "The resource declared application/json but responded with application/problem+json."
      }
    ]);
  });

  it("fails closed when declared and received types need different renderers", () => {
    const check = verifyPaidResponseMediaType({
      declared: "text/plain",
      received: "application/json"
    });
    expect(check.renderer).toBe("download");
    expect(check.warnings.map((warning) => warning.code)).toEqual(["declared_mismatch"]);

    expect(
      verifyPaidResponseMediaType({ declared: "application/json", received: "text/html" }).renderer
    ).toBe("download");
  });

  it("warns when the response is outside the request's Accept ranges", () => {
    const check = verifyPaidResponseMediaType({
      accept: "application/json, text/*;q=0",
      received: "text/plain"
    });
    expect(check.warnings.map((warning) => warning.code)).toEqual(["not_accepted"]);
    expect(
      verifyPaidResponseMediaType({ accept: "application/*", received: "application/geo+json" })
        .warnings
    ).toEqual([]);
    expect(verifyPaidResponseMediaType({ accept: "*/*", received: "text/csv" }).warnings).toEqual(
      []
    );
  });

  it("offers non UTF-8 charsets as downloads", () => {
    const check = verifyPaidResponseMediaType({ received: "text/plain; charset=iso-8859-1" });
    expect(check.renderer).toBe("download");
    expect(check.warnings.map((warning) => warning.code)).toEqual(["unsupported_charset"]);
  });
});

describe("reading paid response bodies", () => {
  const json = verifyPaidResponseMediaType({ received: "application/json" });
  const text = verifyPaidResponseMediaType({ received: "text/plain" });
  const html = verifyPaidResponseMediaType({ received: "text/html" });

  it("parses JSON only through the JSON renderer", () => {
    expect(readPaidResponseBody(encode('{"forecast":"sunny"}'), json)).toEqual({
      body: { forecast: "sunny" },
      media: json,
      truncated: false
    });
  });

  it("never decodes active markup or unknown content", () => {
    const result = readPaidResponseBody(encode("<script>alert(1)</script>"), html);
    expect(result.body).toBeNull();
    expect(result.media.renderer).toBe("download");
  });

  it("falls back to download when JSON does not parse", () => {
    const result = readPaidResponseBody(encode("<html>not json</html>"), json);
    expect(result.body).toBeNull();
    expect(result.media.renderer).toBe("download");
    expect(result.media.warnings.map((warning) => warning.code)).toEqual(["undecodable_body"]);
  });

  it("falls back to download for invalid UTF-8", () => {
    const result = readPaidResponseBody(new Uint8Array([0xff, 0xfe, 0x00]), text);
    expect(result.media.renderer).toBe("download");
  });

  it("bounds inline text", () => {
    const result = readPaidResponseBody(encode("a".repeat(PAID_RESPONSE_TEXT_LIMIT + 10)), text);
    expect(result.truncated).toBe(true);
    expect((result.body as string).length).toBe(PAID_RESPONSE_TEXT_LIMIT);
  });
});
