import { describe, expect, it } from "vitest";

import {
  parseContentLength,
  readBoundedBytes,
  readBoundedJson,
  RESPONSE_BYTE_BUDGETS,
  ResponseTooLargeError
} from "./response-budget";

const SECRET_MARKER = "synthetic-payload-marker";

/** A body delivered as separate chunks, recording how many were pulled. */
function chunkedResponse(chunks: string[], headers: Record<string, string> = {}) {
  const encoder = new TextEncoder();
  let pulled = 0;
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        const next = chunks[pulled];
        if (next === undefined) {
          controller.close();
          return;
        }
        pulled += 1;
        controller.enqueue(encoder.encode(next));
      },
      cancel() {
        cancelled = true;
      }
    },
    { highWaterMark: 0 }
  );
  return {
    response: new Response(body, { headers }),
    stats: () => ({ cancelled, pulled })
  };
}

describe("parseContentLength", () => {
  it.each([
    [null, undefined],
    ["", undefined],
    ["abc", undefined],
    ["-1", undefined],
    ["1.5", undefined],
    ["1e3", undefined],
    ["12, 12", undefined],
    ["99999999999999999999", undefined],
    [" 42 ", 42],
    ["0", 0]
  ])("parses %j as %j", (value, expected) => {
    expect(parseContentLength(value)).toBe(expected);
  });
});

describe("readBoundedBytes", () => {
  it("rejects an oversized declared Content-Length before reading the body", async () => {
    const { response, stats } = chunkedResponse([SECRET_MARKER], { "content-length": "2048" });

    const error = await readBoundedBytes(response, "getResource", 1024).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ResponseTooLargeError);
    expect(error).toMatchObject({
      declaredBytes: 2048,
      limitBytes: 1024,
      operation: "getResource"
    });
    expect(stats().pulled).toBe(0);
    expect(stats().cancelled).toBe(true);
  });

  it("stops a chunked body with no Content-Length once the budget is passed", async () => {
    const { response, stats } = chunkedResponse([
      "a".repeat(600),
      "b".repeat(600),
      "c".repeat(600)
    ]);

    await expect(readBoundedBytes(response, "listResources", 1000)).rejects.toBeInstanceOf(
      ResponseTooLargeError
    );
    expect(stats().pulled).toBe(2);
    expect(stats().cancelled).toBe(true);
  });

  it("enforces the budget on bytes received when Content-Length is invalid", async () => {
    const { response } = chunkedResponse(["x".repeat(2000)], { "content-length": "not-a-number" });

    await expect(readBoundedBytes(response, "searchResources", 1000)).rejects.toMatchObject({
      declaredBytes: undefined,
      limitBytes: 1000
    });
  });

  it("does not trust a deceptive Content-Length that understates the body", async () => {
    const { response } = chunkedResponse(["y".repeat(900), "y".repeat(900)], {
      "content-length": "10"
    });

    await expect(readBoundedBytes(response, "getReceipt", 1000)).rejects.toMatchObject({
      declaredBytes: 10,
      limitBytes: 1000,
      operation: "getReceipt"
    });
  });

  it("returns the full body when it is exactly at the budget", async () => {
    const { response } = chunkedResponse(["z".repeat(500), "z".repeat(500)]);

    const bytes = await readBoundedBytes(response, "getHealth", 1000);

    expect(bytes.byteLength).toBe(1000);
  });

  it("counts bytes, not characters", async () => {
    const { response } = chunkedResponse(["é".repeat(600)]);

    await expect(readBoundedBytes(response, "getHealth", 1000)).rejects.toBeInstanceOf(
      ResponseTooLargeError
    );
  });
});

describe("readBoundedJson", () => {
  it("parses a body within budget", async () => {
    await expect(
      readBoundedJson(Response.json({ ok: true }), "getHealth", RESPONSE_BYTE_BUDGETS.getHealth)
    ).resolves.toEqual({ ok: true });
  });

  it("returns null for an empty or unparseable body", async () => {
    await expect(readBoundedJson(new Response(null), "getHealth", 100)).resolves.toBeNull();
    await expect(readBoundedJson(new Response("{oops"), "getHealth", 100)).resolves.toBeNull();
  });
});

describe("ResponseTooLargeError", () => {
  it("names the operation and limit without echoing response content", async () => {
    const { response } = chunkedResponse([SECRET_MARKER.repeat(100)]);

    const error = (await readBoundedJson(response, "getCapabilities", 256).catch(
      (e: unknown) => e
    )) as ResponseTooLargeError;

    expect(error.message).toBe("The getCapabilities response exceeded the 256 bytes size limit.");
    expect(JSON.stringify({ ...error, message: error.message })).not.toContain(SECRET_MARKER);
  });

  it("formats KiB and MiB limits", () => {
    expect(new ResponseTooLargeError({ limitBytes: 64 * 1024, operation: "a" }).message).toContain(
      "64 KiB"
    );
    expect(
      new ResponseTooLargeError({ limitBytes: 2 * 1024 * 1024, operation: "b" }).message
    ).toContain("2 MiB");
  });
});
