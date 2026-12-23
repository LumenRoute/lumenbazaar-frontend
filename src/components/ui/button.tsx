import { cn } from "@/lib/cn";

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
};

const variants: Record<NonNullable<ButtonProps["variant"]>, string> = {
  danger: "border-red-700 bg-red-700 text-white hover:bg-red-800",
  ghost: "border-transparent bg-transparent text-slate-700 hover:bg-slate-100",
  primary: "border-teal-700 bg-teal-700 text-white hover:bg-teal-800",
  secondary: "border-slate-300 bg-white text-slate-900 hover:bg-slate-50"
};

const sizes: Record<NonNullable<ButtonProps["size"]>, string> = {
  sm: "min-h-8 px-2 py-1 text-xs",
  md: "min-h-10 px-3 py-2 text-sm"
};

/**
 * Button component with motion token support.
 * Uses CSS custom properties for transitions that respect prefers-reduced-motion.
 * The transition is applied via CSS, which is overridden in globals.css
 * when prefers-reduced-motion is detected.
 */
export function Button({ className, variant = "primary", size = "md", ...props }: ButtonProps) {
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-md border shadow-sm disabled:cursor-not-allowed disabled:opacity-60",
        // Apply transition with motion tokens - respects prefers-reduced-motion via globals.css
        "transition-colors",
        "duration-[var(--motion-duration-base)]",
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    />
  );
}
