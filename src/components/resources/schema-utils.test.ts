import { describe, expect, it } from "vitest";

import { demoResources } from "@/fixtures/lumenbazaar";
import type { JsonObject } from "@/services/api/schemas";

import {
  buildExampleFromSchema,
  flattenSchemaForVirtualization,
  lintResourceSchemas,
  lintSchema,
  prettyJson,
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
    expect(rows[0]).toEqual({
      depth: 0,
      key: "user",
      path: "user",
      pointer: "/properties/user",
      type: "object"
    });
    expect(rows[1]).toEqual({
      depth: 1,
      key: "name",
      path: "user.name",
      pointer: "/properties/user/properties/name",
      type: "string"
    });
  });

  it("renders oneOf, anyOf, and allOf branches with labels and discriminator hints", () => {
    const schema = {
      type: "object",
      properties: {
        pet: {
          discriminator: { propertyName: "kind" },
          oneOf: [
            {
              properties: { kind: { const: "cat", type: "string" }, lives: { type: "integer" } },
              required: ["kind", "lives"],
              type: "object"
            },
            {
              properties: { kind: { const: "dog", type: "string" }, bark: { type: "boolean" } },
              required: ["kind"],
              type: "object"
            }
          ]
        }
      }
    };
    const rows = flattenSchemaForVirtualization(schema as unknown as JsonObject, new Set(["pet"]));
    expect(rows.map((row) => row.key)).toEqual([
      "pet",
      "oneOf[0]",
      "kind",
      "lives",
      "oneOf[1]",
      "kind",
      "bark"
    ]);
    expect(rows.find((row) => row.key === "oneOf[0]")?.discriminator).toBe("kind: cat");
    expect(rows.find((row) => row.key === "oneOf[1]")?.discriminator).toBe("kind: dog");
    expect(rows.find((row) => row.key === "lives")?.required).toBe(true);
  });

  it("keeps inherited required fields accurate for allOf compositions", () => {
    const schema = {
      allOf: [
        { properties: { id: { type: "string" } }, required: ["id"], type: "object" },
        { properties: { name: { type: "string" } }, required: ["name"], type: "object" }
      ],
      type: "object"
    };
    const rows = flattenSchemaForVirtualization(schema as unknown as JsonObject, new Set());
    expect(rows.find((row) => row.key === "id")?.required).toBe(true);
    expect(rows.find((row) => row.key === "name")?.required).toBe(true);
    expect(rows.filter((row) => row.branch === "allOf")).toHaveLength(2);
  });

  it("terminates recursive schemas with a bounded fallback and handles malformed compositions", () => {
    const recursive = {
      $defs: {
        Node: {
          properties: {
            child: { $ref: "#/$defs/Node" },
            value: { type: "string" }
          },
          type: "object"
        }
      },
      $ref: "#/$defs/Node"
    };
    const expanded = new Set<string>();
    let path = "child";
    for (let i = 0; i < 10; i++) {
      expanded.add(path);
      path = `${path}.child`;
    }
    const rows = flattenSchemaForVirtualization(recursive as unknown as JsonObject, expanded);
    expect(rows.some((row) => row.bounded && row.key === "Recursive schema truncated")).toBe(true);
    expect(rows.length).toBeLessThan(100);

    const malformed = flattenSchemaForVirtualization(
      { oneOf: "not-an-array", type: "object" } as unknown as JsonObject,
      new Set()
    );
    expect(malformed.some((row) => row.key === "oneOf (unsupported)")).toBe(true);
  });

  it("builds examples through allOf and oneOf compositions", () => {
    const example = buildExampleFromSchema({
      allOf: [{ properties: { id: { examples: ["abc"], type: "string" } }, type: "object" }],
      type: "object"
    } as unknown as JsonObject);
    expect(example).toEqual({ id: "abc" });

    const unionExample = buildExampleFromSchema({
      oneOf: [{ properties: { kind: { examples: ["cat"], type: "string" } }, type: "object" }]
    } as unknown as JsonObject);
    expect(unionExample).toEqual({ kind: "cat" });
  });

  it("round-trips reserved characters in canonical field fragments", () => {
    const pointer = "/properties/a~0b/properties/c%20d/properties/e~1f/properties/g%23h";
    const fragment = schemaFieldFragment("input", pointer);
    expect(parseSchemaFieldFragment(fragment)).toEqual({ pointer, section: "input" });
    expect(expansionPathsForPointer(pointer)).toEqual(["a~b", "a~b.c%20d", "a~b.c%20d.e/f"]);
  });

  it("rejects invalid fragments and unknown fields", () => {
    expect(parseSchemaFieldFragment("#schema-input=/properties/%E0%A4%A")).toBeNull();
    expect(parseSchemaFieldFragment("#schema-input=/properties/~2")).toBeNull();
    expect(parseSchemaFieldFragment("#other=/properties/city")).toBeNull();
    expect(
      resolveSchemaFieldLink(
        { properties: { city: { type: "string" } }, type: "object" } as unknown as JsonObject,
        "/properties/missing"
      )
    ).toBeNull();
  });

  it("resolves valid deep links to expansion paths", () => {
    const schema = {
      properties: {
        user: { properties: { name: { type: "string" } }, type: "object" }
      },
      type: "object"
    } as unknown as JsonObject;
    expect(resolveSchemaFieldLink(schema, "/properties/user/properties/name")).toEqual({
      expansionPaths: ["user"],
      pointer: "/properties/user/properties/name"
    });
  });

  it("generates examples for nested objects and arrays with bounded recursion", () => {
    const schema = {
      type: "object",
      properties: {
        id: { type: "integer" },
        tags: { type: "array", items: { type: "string" } },
        metadata: {
          type: "object",
          properties: {
            self: { $ref: "#/$defs/node" }
          }
        }
      },
      required: ["id"]
    };

    const example = buildExampleFromSchema(schema);
    expect(example).toEqual({
      id: 1,
      tags: ["example"],
      metadata: {
        self: null
      }
    });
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

  it("keeps hidden directional controls visible and lossless in JSON views", () => {
    const stored = { "na\u202eme": "שלום", type: "object" };
    const json = prettyJson(stored);

    expect(json).toContain("na\\u202eme");
    expect(json).toContain("שלום");
    expect(JSON.parse(json)).toEqual(stored);
  });

  it("isolates right-to-left field names inside lint messages", () => {
    const findings = lintSchema(
      { properties: {}, required: ["مدينة", "ci\u202ety"], type: "object" },
      "input"
    );

    const undeclared = findings.filter((finding) => finding.rule === "required.undeclared");

    expect(undeclared.map((finding) => finding.message)).toEqual([
      'Required property "\u2068مدينة\u2069" is not declared in properties.',
      'Required property "ci[U+202E]ty" is not declared in properties.'
    ]);
  });
});
