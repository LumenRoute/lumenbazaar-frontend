/**
 * Unicode controls that change text direction without being visible. Names
 * follow the Unicode Bidirectional Algorithm (UAX #9).
 */
const DIRECTIONAL_CONTROLS: Record<string, string> = {
  "\u061c": "ALM",
  "\u200e": "LRM",
  "\u200f": "RLM",
  "\u202a": "LRE",
  "\u202b": "RLE",
  "\u202c": "PDF",
  "\u202d": "LRO",
  "\u202e": "RLO",
  "\u2066": "LRI",
  "\u2067": "RLI",
  "\u2068": "FSI",
  "\u2069": "PDI"
};

const directionalControls = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

/**
 * Embeddings, overrides, and isolates. Unlike the marks ALM, LRM, and RLM,
 * which ordinary right-to-left text relies on, these can reorder other text,
 * and an unmatched one can end the isolation around it.
 */
const reorderingControls = /[\u202a-\u202e\u2066-\u2069]/g;

const rightToLeftText =
  /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Adlam}]/u;

function codePoint(control: string): string {
  return `U+${control.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}`;
}

/** Lists each distinct directional control in a value, for example `U+202E RLO`. */
export function describeDirectionalControls(value: string): string[] {
  return [...new Set(value.match(directionalControls) ?? [])].map(
    (control) => `${codePoint(control)} ${DIRECTIONAL_CONTROLS[control]}`
  );
}

/** Replaces hidden directional controls with visible markers, for inspection views only. */
export function revealDirectionalControls(value: string): string {
  return value.replace(directionalControls, (control) => `[${codePoint(control)}]`);
}

/** Leaves out the controls that could escape an isolated element, for display only. */
export function withoutReorderingControls(value: string): string {
  return value.replace(reorderingControls, "");
}

/**
 * Writes directional controls as JSON escapes. The result parses back to the
 * same value, so it is safe to show, copy, and edit.
 */
export function escapeDirectionalControlsInJson(json: string): string {
  return json.replace(
    directionalControls,
    (control) => `\\u${control.charCodeAt(0).toString(16).padStart(4, "0")}`
  );
}

/**
 * Isolates an untrusted value inside a plain string, such as an accessible name
 * or a message, where no element can do it. Hidden controls become visible.
 */
export function isolateInText(value: string): string {
  const visible = revealDirectionalControls(value);
  return rightToLeftText.test(visible) ? `\u2068${visible}\u2069` : visible;
}
