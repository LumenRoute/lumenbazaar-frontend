import { describe, expect, it } from "vitest";

import {
  boundForDisplay,
  describeInvisibleCharacters,
  METADATA_DISPLAY_LIMITS
} from "./display-limits";

describe("metadata display limits", () => {
  it("leaves values within the limit unchanged", () => {
    expect(boundForDisplay("Weather API", METADATA_DISPLAY_LIMITS.name)).toEqual({
      display: "Weather API",
      length: 11,
      truncated: false
    });
  });

  it("cuts long unbroken strings to the limit", () => {
    const value = "x".repeat(5_000);
    const bounded = boundForDisplay(value, METADATA_DISPLAY_LIMITS.url);
    expect(bounded.truncated).toBe(true);
    expect(bounded.display).toHaveLength(METADATA_DISPLAY_LIMITS.url);
    expect(bounded.length).toBe(5_000);
  });

  it("never splits emoji, combining marks, or surrogate pairs", () => {
    const family = "👨‍👩‍👧‍👦";
    const accented = "e\u0301";
    const bounded = boundForDisplay(`${family}${accented}${family}`, 2);
    expect(bounded).toEqual({ display: `${family}${accented}`, length: 3, truncated: true });
  });

  it("counts right-to-left and CJK text by character", () => {
    expect(boundForDisplay("مرحبا بالعالم", 5)).toMatchObject({
      display: "مرحبا",
      truncated: true
    });
    expect(boundForDisplay("天気予報サービス", 4)).toMatchObject({
      display: "天気予報",
      truncated: true
    });
  });

  it("describes invisible characters but not emoji joiners", () => {
    expect(describeInvisibleCharacters("pay\u200bto\ufeff\u200b")).toEqual([
      "U+200B ZERO WIDTH SPACE",
      "U+FEFF ZERO WIDTH NO-BREAK SPACE"
    ]);
    expect(describeInvisibleCharacters("👨‍👩‍👧")).toEqual([]);
  });
});
