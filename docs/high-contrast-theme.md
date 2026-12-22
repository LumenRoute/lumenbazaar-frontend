# High-contrast theme

A token-based high-contrast theme is available from the header theme selector
and is persisted in local storage.

## Selection behavior

- **Match system contrast** (default) follows `prefers-contrast: more` and
  updates when the operating-system preference changes.
- **Default contrast** forces the standard palette.
- **High contrast** forces the high-contrast palette until changed.

The resolved theme is applied as `data-theme="light|high-contrast"` on the
document root.

## Tokens and contrast targets

High-contrast values are declared in `src/app/globals.css`:

| Token                       | Value     | Contrast on `#000` |
| --------------------------- | --------- | ------------------ |
| `--foreground`              | `#ffffff` | 21:1               |
| `--border`                  | `#ffffff` | 21:1               |
| `--brand` / `--accent` link | `#7dd3fc` | ~12:1              |
| `--warning`                 | `#fde68a` | ~17:1              |
| `--danger`                  | `#fca5a5` | ~10:1              |
| `--data-viz-positive`       | `#a7f3d0` | ~16:1              |
| `--data-viz-negative`       | `#fecaca` | ~13:1              |
| `--data-viz-neutral`        | `#e5e7eb` | ~16:1              |

Shared surfaces (cards, page shell, badges, notices) and data-visualisation
elements consume the same tokens, so critical routes keep strong separation in
both desktop and mobile layouts. Focus outlines use a 3 px `--focus-ring` outline
with a 2 px offset.

## Status semantics

Operational statuses use `StatusBadge` from `src/components/ui/badge.tsx`. It pairs each status with
an icon, visible text, and a tone, so no state depends on color alone. Add a new status to
`statusSemantics` instead of choosing a tone in a component. A status that is not listed renders as
neutral with the unknown icon, never as a success.

Settlement charts give the failed series a striped pattern and a legend.

With `forced-colors: active` the browser replaces author colors. Badges then keep their tone through
border style, and chart bars are painted with system colors: solid for settled, striped for failed.
`tests/e2e/status-semantics.spec.ts` checks badge text, icons, contrast, and forced colors.
