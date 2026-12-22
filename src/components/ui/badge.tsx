import {
  CheckCircle2,
  CircleDashed,
  CircleHelp,
  CircleSlash,
  Clock,
  Hourglass,
  Inbox,
  OctagonAlert,
  ShieldCheck,
  TriangleAlert,
  XCircle,
  type LucideIcon
} from "lucide-react";

import { cn } from "@/lib/cn";

export type BadgeTone = "neutral" | "success" | "warning" | "danger" | "info";

type BadgeProps = {
  children: React.ReactNode;
  tone?: BadgeTone;
  className?: string;
};

const tones: Record<BadgeTone, string> = {
  danger: "border-red-200 bg-red-50 text-red-700",
  info: "border-blue-200 bg-blue-50 text-blue-700",
  neutral: "border-slate-200 bg-slate-50 text-slate-700",
  success: "border-emerald-200 bg-emerald-50 text-emerald-700",
  warning: "border-amber-200 bg-amber-50 text-amber-800"
};

export function Badge({ children, className, tone = "neutral" }: BadgeProps) {
  return (
    <span
      className={cn(
        "relative inline-flex min-h-6 items-center gap-1 rounded border px-2 py-0.5 text-xs font-medium",
        tones[tone],
        className
      )}
      data-tone={tone}
    >
      {children}
    </span>
  );
}

/**
 * The operational status vocabulary. Every status pairs its color with an icon
 * and its visible text, so no state depends on color alone.
 */
const statusSemantics = {
  critical: { icon: OctagonAlert, tone: "danger" },
  degraded: { icon: TriangleAlert, tone: "warning" },
  down: { icon: XCircle, tone: "danger" },
  failed: { icon: XCircle, tone: "danger" },
  healthy: { icon: CheckCircle2, tone: "success" },
  missing: { icon: XCircle, tone: "danger" },
  operational: { icon: CheckCircle2, tone: "success" },
  passed: { icon: CheckCircle2, tone: "success" },
  pending: { icon: Clock, tone: "warning" },
  received: { icon: Inbox, tone: "neutral" },
  reserved: { icon: CircleDashed, tone: "warning" },
  settled: { icon: CheckCircle2, tone: "success" },
  stale: { icon: Hourglass, tone: "warning" },
  supported: { icon: CheckCircle2, tone: "success" },
  unavailable: { icon: CircleSlash, tone: "neutral" },
  unknown: { icon: CircleHelp, tone: "neutral" },
  unsupported: { icon: XCircle, tone: "danger" },
  verified: { icon: ShieldCheck, tone: "warning" },
  warning: { icon: TriangleAlert, tone: "warning" }
} as const satisfies Record<string, { icon: LucideIcon; tone: BadgeTone }>;

export type OperationalStatus = keyof typeof statusSemantics;

export const operationalStatuses = Object.keys(statusSemantics) as OperationalStatus[];

type StatusBadgeProps = {
  className?: string;
  /** Visible text. Defaults to the status itself. */
  label?: string;
  status: OperationalStatus;
  /** Names what the status describes when nothing next to the badge does. Read by screen readers. */
  subject?: string;
};

export function StatusBadge({ className, label, status, subject }: StatusBadgeProps) {
  // Data can carry a status this build does not know. It must never look like a success.
  const known = Object.hasOwn(statusSemantics, status);
  const { icon: Icon, tone } = statusSemantics[known ? status : "unknown"];

  return (
    <Badge className={className} tone={tone}>
      <Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
      {subject ? <span className="sr-only">{subject}: </span> : null}
      {label ?? status}
    </Badge>
  );
}
