import type { JsonObject, JsonValue } from "@/services/api/schemas";

export const SCHEMA_VIRTUALIZATION_THRESHOLD = 50;

export type FlattenedSchemaRow = {
  depth: number;
  key: string;
  path: string;
  type: string;
};

export type SchemaValidationStatus = {
  inputValid: boolean;
  outputValid: boolean;
  messages: string[];
};

export type SchemaLintSeverity = "error" | "warning";

export type SchemaLintDocument = "input" | "output";

export type SchemaLintFinding = {
  document: SchemaLintDocument;
  /** JSON Pointer path to the field inside its schema document. */
  path: string;
  severity: SchemaLintSeverity;
  rule: string;
  message: string;
};

const SUPPORTED_SCHEMA_TYPES = new Set([
  "array",
  "boolean",
  "integer",
  "null",
  "number",
  "object",
  "string"
]);
const MAX_LINT_NODES = 500;
const MAX_LINT_DEPTH = 32;

function escapeJsonPointer(segment: string) {
  return segment.replace(/~/g, "~0").replace(/\//g, "~1");
}

function joinPointer(base: string, segment: string) {
  return `${base}/${escapeJsonPointer(segment)}`;
}

/**
 * Lints a JSON schema with a bounded walk. Errors block publication; warnings
 * stay visible and never mutate the schema.
 */
export function lintSchema(schema: JsonObject, document: SchemaLintDocument): SchemaLintFinding[] {
  const findings: SchemaLintFinding[] = [];
  let visited = 0;
  let truncated = false;

  const add = (path: string, severity: SchemaLintSeverity, rule: string, message: string) => {
    findings.push({ document, message, path: path || "/", rule, severity });
  };

  function walk(node: JsonValue, pointer: string, depth: number) {
    if (visited >= MAX_LINT_NODES || depth > MAX_LINT_DEPTH) {
      truncated = true;
      return;
    }
    visited += 1;

    if (!isPlainObject(node)) {
      add(pointer, "error", "schema.node", "Schema node must be a JSON object.");
      return;
    }

    if (node.type !== undefined) {
      if (typeof node.type !== "string" || !SUPPORTED_SCHEMA_TYPES.has(node.type)) {
        add(
          joinPointer(pointer, "type"),
          "error",
          "type.unsupported",
          "Schema type is not supported."
        );
      }
    }

    if (node.required !== undefined) {
      if (!Array.isArray(node.required)) {
        add(
          joinPointer(pointer, "required"),
          "error",
          "required.type",
          "Required must be an array of property names."
        );
      } else {
        const properties = isPlainObject(node.properties) ? node.properties : {};
        const seen = new Set<string>();
        node.required.forEach((entry, index) => {
          const entryPointer = joinPointer(joinPointer(pointer, "required"), String(index));
          if (typeof entry !== "string" || entry.trim() === "") {
            add(
              entryPointer,
              "error",
              "required.name",
              "Required entry must be a non-empty property name."
            );
            return;
          }
          if (!(entry in properties)) {
            add(
              entryPointer,
              "error",
              "required.undeclared",
              `Required property \"${entry}\" is not declared in properties.`
            );
          }
          if (seen.has(entry)) {
            add(
              entryPointer,
              "warning",
              "required.duplicate",
              `Required property \"${entry}\" is listed more than once.`
            );
          }
          seen.add(entry);
        });
      }
    }

    if (node.properties !== undefined && !isPlainObject(node.properties)) {
      add(
        joinPointer(pointer, "properties"),
        "error",
        "properties.type",
        "Properties must be a JSON object."
      );
      return;
    }

    if (node.type === "object") {
      const properties = isPlainObject(node.properties) ? node.properties : undefined;
      if (properties === undefined) {
        add(
          pointer,
          "warning",
          "object.properties",
          "Object schema has no properties and accepts any shape."
        );
      } else if (Object.keys(properties).length === 0) {
        add(
          joinPointer(pointer, "properties"),
          "warning",
          "object.empty",
          "Object schema has no defined properties."
        );
      }
    }

    if (node.type === "array" && node.items === undefined) {
      add(pointer, "warning", "array.items", "Array schema has no items definition.");
    }

    if (node.enum !== undefined && (!Array.isArray(node.enum) || node.enum.length === 0)) {
      add(joinPointer(pointer, "enum"), "error", "enum.empty", "Enum must be a non-empty array.");
    }

    if (
      node.type === undefined &&
      node.enum === undefined &&
      node.anyOf === undefined &&
      node.oneOf === undefined &&
      node.allOf === undefined
    ) {
      add(
        pointer,
        "warning",
        "type.missing",
        "Schema node has no type, which makes its shape ambiguous."
      );
    }

    if (isPlainObject(node.properties)) {
      for (const [key, child] of Object.entries(node.properties)) {
        walk(child, joinPointer(joinPointer(pointer, "properties"), key), depth + 1);
      }
    }

    if (node.items !== undefined) {
      walk(node.items, joinPointer(pointer, "items"), depth + 1);
    }
  }

  walk(schema, "", 0);

  if (truncated) {
    add("/", "warning", "lint.truncated", "Schema is too large; further fields were not linted.");
  }

  return findings;
}

export function lintResourceSchemas(
  inputSchema: JsonObject,
  outputSchema: JsonObject
): SchemaLintFinding[] {
  return [...lintSchema(inputSchema, "input"), ...lintSchema(outputSchema, "output")];
}

export function formatSchemaLintLocation(finding: SchemaLintFinding) {
  return `${finding.document}Schema ${finding.path}`;
}

export function validateResourceSchemas(
  inputSchema: JsonObject,
  outputSchema: JsonObject
): SchemaValidationStatus {
  const messages: string[] = [];
  const inputValid = isObjectSchema(inputSchema);
  const outputValid = isObjectSchema(outputSchema);
  const lintErrors = lintResourceSchemas(inputSchema, outputSchema).filter(
    (finding) => finding.severity === "error"
  );
  for (const finding of lintErrors) {
    messages.push(`${formatSchemaLintLocation(finding)}: ${finding.message}`);
  }

  if (!inputValid) {
    messages.push("Input schema should describe an object.");
  }

  if (!outputValid) {
    messages.push("Output schema should describe an object.");
  }

  return {
    inputValid,
    messages,
    outputValid
  };
}

export function buildExampleFromSchema(schema: JsonObject): JsonObject {
  const properties = schema.properties;

  if (!isPlainObject(properties)) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(properties).map(([key, value]) => [key, exampleForProperty(value)])
  );
}

export function prettyJson(value: JsonValue) {
  return JSON.stringify(value, null, 2);
}

function exampleForProperty(schema: JsonValue): JsonValue {
  if (!isPlainObject(schema)) {
    return null;
  }

  const examples = schema.examples;

  if (Array.isArray(examples) && examples.length > 0) {
    return (examples[0] ?? null) as JsonValue;
  }

  switch (schema.type) {
    case "array":
      return [];
    case "boolean":
      return true;
    case "integer":
    case "number":
      return 1;
    case "object":
      return {};
    case "string":
      return "example";
    default:
      return null;
  }
}

function isObjectSchema(schema: JsonObject) {
  return schema.type === "object" && isPlainObject(schema.properties);
}

function isPlainObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function flattenSchemaForVirtualization(
  schema: JsonObject,
  expandedPaths: Set<string>,
  searchQuery?: string
): FlattenedSchemaRow[] {
  const shouldExpand = (path: string, obj: JsonObject): boolean => {
    if (searchQuery && JSON.stringify(obj).includes(searchQuery)) return true;
    return expandedPaths.has(path);
  };
  const rows: FlattenedSchemaRow[] = [];

  function walk(obj: JsonObject, path: string, depth: number) {
    if (obj.properties && isPlainObject(obj.properties)) {
      for (const [key, val] of Object.entries(obj.properties)) {
        const currentPath = path ? `${path}.${key}` : key;
        const node = val as JsonObject;
        rows.push({
          depth,
          key,
          path: currentPath,
          type: node.type || "any"
        });

        if (node.type === "object" && shouldExpand(currentPath, node)) {
          walk(node, currentPath, depth + 1);
        }
      }
    }
  }

  walk(schema, "", 0);
  return rows;
}
