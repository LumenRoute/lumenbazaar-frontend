# Long Seller Metadata

Source: `src/lib/display-limits.ts`, `src/components/ui/expandable-text.tsx`

Seller metadata is untrusted and can be very long. Display limits apply to the
rendered text only; stored and copied values are always complete.

| Kind               | Limit (characters) | Where                                              |
| ------------------ | ------------------ | -------------------------------------------------- |
| Name               | 80                 | Resource cards, detail page heading                |
| Description        | 280                | Resource cards, detail page                        |
| URL and identifier | 120                | Detail page fields, seller, challenge resource URL |
| Schema label       | 64                 | Schema field names, matched search terms           |

Limits count grapheme clusters, so a cut never splits an emoji, a combining
sequence, or a surrogate pair. Long unbroken strings wrap at any point, so they
cannot overflow cards or push primary actions out of view.

## Expanding

`ExpandableText` shows a shortened value with a **Show full …** button next to
the text, never inside it, so headings keep their accessible name. The button
reports `aria-expanded`, points at the text with `aria-controls`, announces the
full length, and expands the value in place. Card titles stay shortened; the
complete name is on the detail page.

## Copying

Copy actions always copy the complete value. When the displayed value is
shortened, the copy button says so, for example **Copy full Resource (412
characters)**. Values that contain invisible characters such as U+200B ZERO
WIDTH SPACE show a notice naming them, next to the existing notice for hidden
text-direction controls.
