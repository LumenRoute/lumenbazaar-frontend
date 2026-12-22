import {
  describeDirectionalControls,
  revealDirectionalControls,
  withoutReorderingControls
} from "@/lib/bidi";

/**
 * Renders untrusted text so that its direction cannot affect the text around
 * it. The stored value is never changed.
 *
 * Use `inspect` where the reader checks or copies the exact value: hidden
 * directional controls are then shown as markers such as `[U+202E]`.
 */
export function BidiText({ children, inspect = false }: { children: string; inspect?: boolean }) {
  return (
    <bdi>{inspect ? revealDirectionalControls(children) : withoutReorderingControls(children)}</bdi>
  );
}

/** Warns that a value carries hidden directional controls. Renders nothing otherwise. */
export function DirectionalControlNotice({ label, value }: { label: string; value: string }) {
  const controls = describeDirectionalControls(value);

  if (controls.length === 0) {
    return null;
  }

  return (
    <p className="mt-1 text-xs text-amber-800" role="note">
      {label} contains hidden text-direction controls: {controls.join(", ")}.
    </p>
  );
}
