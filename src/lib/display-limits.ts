/**
 * Shared display limits for untrusted seller metadata. Limits count grapheme
 * clusters (user-perceived characters), so a cut never splits an emoji,
 * a combining sequence, or a surrogate pair. Limits apply to display only:
 * stored and copied values are always complete.
 */
export const METADATA_DISPLAY_LIMITS = {
  description: 280,
  name: 80,
  schemaLabel: 64,
  url: 120
} as const;

export type MetadataDisplayKind = keyof typeof METADATA_DISPLAY_LIMITS;

export type BoundedDisplayValue = {
  /** The leading part of the value that fits the limit. */
  display: string;
  /** Total length of the complete value, in grapheme clusters. */
  length: number;
  truncated: boolean;
};

const segmenter =
  typeof Intl !== "undefined" && "Segmenter" in Intl
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : undefined;

function graphemes(value: string): string[] {
  if (segmenter === undefined) return Array.from(value);
  return Array.from(segmenter.segment(value), (segment) => segment.segment);
}

/** Cuts a value to at most `limit` grapheme clusters for display. */
export function boundForDisplay(value: string, limit: number): BoundedDisplayValue {
  const clusters = graphemes(value);
  if (clusters.length <= limit) {
    return { display: value, length: clusters.length, truncated: false };
  }
  return {
    display: clusters.slice(0, Math.max(0, limit)).join(""),
    length: clusters.length,
    truncated: true
  };
}

/**
 * Invisible format characters that can hide inside a copied value. Directional
 * controls are reported separately by `describeDirectionalControls`, and the
 * zero width joiner is left out because emoji sequences rely on it.
 */
const INVISIBLE_CHARACTERS: Record<string, string> = {
  "\u00ad": "SOFT HYPHEN",
  "\u180e": "MONGOLIAN VOWEL SEPARATOR",
  "\u200b": "ZERO WIDTH SPACE",
  "\u200c": "ZERO WIDTH NON-JOINER",
  "\u2060": "WORD JOINER",
  "\u2061": "FUNCTION APPLICATION",
  "\u2062": "INVISIBLE TIMES",
  "\u2063": "INVISIBLE SEPARATOR",
  "\u2064": "INVISIBLE PLUS",
  "\ufeff": "ZERO WIDTH NO-BREAK SPACE"
};

const invisibleCharacters = /[\u00ad\u180e\u200b\u200c\u2060-\u2064\ufeff]/g;

/** Lists each distinct invisible character in a value, for example `U+200B ZERO WIDTH SPACE`. */
export function describeInvisibleCharacters(value: string): string[] {
  return [...new Set(value.match(invisibleCharacters) ?? [])].map(
    (character) =>
      `U+${character.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")} ${
        INVISIBLE_CHARACTERS[character]
      }`
  );
}
