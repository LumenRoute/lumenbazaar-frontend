import { describe, expect, it } from "vitest";

import { demoResources } from "@/fixtures/lumenbazaar";
import type { JsonObject } from "@/services/api/schemas";

import {
  buildExampleFromSchema,
  flattenSchemaForVirtualization,
  lintResourceSchemas,
  lintSchema,
  validateResourceSchemas
} from "./schema-utils";

describe("schema viewer utilities", () => {
  it("builds deterministic examples from simple JSON schemas", () => {
    const example = buildExampleFromSchema(demoResources[0]!.inputSchema);

    expect(example).toEqual({
      city: "Lagos"
    });
  });

  it("reports schema validation status", () => {
    const status = validateResourceSchemas(
      demoResources[0]!.inputSchema,
      demoResources[0]!.outputSchema
    );

    expect(status.inputValid).toBe(true);
    expect(status.outputValid).toBe(true);
    expect(status.messages).toEqual([]);
  });

  it("flattens nested schemas for virtualization", () => {
    const schema = {
      type: "object",
      properties: {
        user: { type: "object", properties: { name: { type: "string" } } }
      }
    };
    const rows = flattenSchemaForVirtualization(schema as JsonObject, new Set(["user"]));
    expect(rows.length).toBe(2);
    expect(rows[0]).toEqual({ depth: 0, key: "user", path: "user", type: "object" });
    expect(rows[1]).toEqual({ depth: 1, key: "name", path: "user.name", type: "string" });
  });
});

describe("schema lint feedback", () => {
  it("accepts a valid object schema without findings", () => {
    const findings = lintResourceSchemas(
      {
        properties: { city: { type: "string" } },
        required: ["city"],
        type: "object"
      },
      {
        properties: { temperatureC: { type: "number" } },
        type: "object"
      }
    );

    expect(findings).toEqual([]);
  });

  it("reports blocking errors with stable JSON Pointer paths and rule ids", () => {
    const findings = lintSchema(
      {
        properties: { city: { type: "unsupported-type" } },
        required: ["missing"],
        type: "object"
      },
      "input"
    );

    expect(findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          document: "input",
          path: "/required/0",
          rule: "required.undeclared",
          severity: "error"
        }),
        expect.objectContaining({
          document: "input",
          path: "/properties/city/type",
          rule: "type.unsupported",
          severity: "error"
        })
      ])
    );
  });

  it("reports ambiguous shapes as advisory warnings", () => {
    const findings = lintSchema({ properties: { note: {} }, type: "object" }, "output");

    expect(findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: "/properties/note",
          rule: "type.missing",
          severity: "warning"
        })
      ])
    );
    expect(findings.some((finding) => finding.severity === "error")).toBe(false);
  });

  it("escapes JSON Pointer segments", () => {
    const findings = lintSchema(
      { properties: { "a/b~c": { type: "bad" } }, type: "object" },
      "input"
    );

    expect(findings[0]?.path).toBe("/properties/a~1b~0c/type");
  });
});
