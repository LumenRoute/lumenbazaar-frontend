"use client";

import { useId, useState } from "react";

import { BidiText } from "@/components/ui/bidi-text";
import { cn } from "@/lib/cn";
import { boundForDisplay, describeInvisibleCharacters } from "@/lib/display-limits";

type ExpandableTextProps = {
  /** Element that holds the text, for example a heading. Defaults to `span`. */
  as?: "h2" | "h3" | "p" | "span";
  className?: string;
  /** Show hidden directional controls as markers, for inspection views. */
  inspect?: boolean;
  /** Field name used in the toggle's accessible label. */
  label: string;
  /** Display limit in grapheme clusters, usually from `METADATA_DISPLAY_LIMITS`. */
  limit: number;
  value: string;
};

/**
 * Shows untrusted metadata within a display limit, with a keyboard-accessible
 * control to expand the complete value in place. Long unbroken strings wrap at
 * any point, so they cannot overflow the surrounding layout or primary actions.
 * The toggle sits next to the text element, never inside it, so headings keep
 * their accessible name.
 */
export function ExpandableText({
  as: Element = "span",
  className,
  inspect = false,
  label,
  limit,
  value
}: ExpandableTextProps) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const bounded = boundForDisplay(value, limit);
  const showFull = expanded || !bounded.truncated;

  return (
    <div className="min-w-0 [overflow-wrap:anywhere]">
      <Element className={cn("min-w-0 [overflow-wrap:anywhere]", className)} id={id}>
        <BidiText inspect={inspect}>{showFull ? value : bounded.display}</BidiText>
        {showFull ? null : <span aria-hidden="true">…</span>}
      </Element>
      {bounded.truncated ? (
        <button
          aria-controls={id}
          aria-expanded={expanded}
          className="mt-1 inline-flex min-h-8 items-center rounded text-xs font-medium text-teal-800 underline underline-offset-2 hover:text-teal-950 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
          onClick={() => setExpanded((current) => !current)}
          type="button"
        >
          {expanded ? `Show less of ${label}` : `Show full ${label}`}{" "}
          <span className="sr-only">({bounded.length} characters)</span>
        </button>
      ) : null}
    </div>
  );
}

/** Warns that a value carries invisible characters. Renders nothing otherwise. */
export function InvisibleCharacterNotice({ label, value }: { label: string; value: string }) {
  const characters = describeInvisibleCharacters(value);
  if (characters.length === 0) return null;

  return (
    <p className="mt-1 text-xs text-amber-800" role="note">
      {label} contains invisible characters: {characters.join(", ")}.
    </p>
  );
}
