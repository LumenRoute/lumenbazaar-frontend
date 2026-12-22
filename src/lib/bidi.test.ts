import { describe, expect, it } from "vitest";

import {
  describeDirectionalControls,
  escapeDirectionalControlsInJson,
  isolateInText,
  revealDirectionalControls,
  withoutReorderingControls
} from "./bidi";

const RLO = "\u202e";
const PDI = "\u2069";
const RLM = "\u200f";

describe("bidirectional text helpers", () => {
  it("names each distinct hidden control once", () => {
    expect(describeDirectionalControls(`a${RLO}b${RLO}c${PDI}`)).toEqual([
      "U+202E RLO",
      "U+2069 PDI"
    ]);
    expect(describeDirectionalControls("خدمة الطقس")).toEqual([]);
  });

  it("makes every hidden control visible for inspection", () => {
    const controls = [
      ..."\u061c\u200e\u200f\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069"
    ];

    for (const control of controls) {
      const revealed = revealDirectionalControls(`a${control}b`);
      expect(revealed).toMatch(/^a\[U\+[0-9A-F]{4}\]b$/);
      expect(describeDirectionalControls(revealed)).toEqual([]);
    }
  });

  it("drops controls that can reorder other text but keeps direction marks", () => {
    expect(withoutReorderingControls(`safe${RLO}txt${PDI}`)).toBe("safetxt");
    expect(withoutReorderingControls(`שלום!${RLM}`)).toBe(`שלום!${RLM}`);
  });

  it("escapes controls in JSON without changing the parsed value", () => {
    const stored = { [`na${RLO}me`]: `שלום${RLM}`, plain: "متاح" };
    const json = escapeDirectionalControlsInJson(JSON.stringify(stored));

    expect(json).toContain("\\u202e");
    expect(json).toContain("متاح");
    expect(describeDirectionalControls(json)).toEqual([]);
    expect(JSON.parse(json)).toEqual(stored);
  });

  it("isolates only right-to-left values in plain strings", () => {
    expect(isolateInText("city")).toBe("city");
    expect(isolateInText("مدينة")).toBe("\u2068مدينة\u2069");
    expect(isolateInText(`مدينة${PDI}`)).toBe("\u2068مدينة[U+2069]\u2069");
  });
});
