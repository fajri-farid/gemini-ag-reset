import { Layers, Sparkles, Users, Zap } from "lucide-react";
import {
  formatResetKindLabel,
  formatResetPlanBadge,
  normalizeResetKind,
} from "@/lib/reset-meta";
import type { Locale, ResetKind } from "@/lib/types";

interface ResetKindBadgeProps {
  kind?: ResetKind;
  locale: Locale;
  showRegular?: boolean;
  prefix?: string;
  size?: "sm" | "hero";
}

export function ResetKindBadge({
  kind,
  locale,
  showRegular = false,
  prefix,
  size = "sm",
}: ResetKindBadgeProps) {
  const normalized = normalizeResetKind(kind);
  if (normalized === "regular" && !showRegular) {
    return null;
  }

  const label = formatResetKindLabel(normalized, locale);
  const fullLabel = prefix ? `${prefix} ${label}` : label;
  const sizeClass =
    size === "hero"
      ? "rounded-lg border-2 border-ink px-2.5 py-1 text-xs"
      : "rounded-md border-[1.5px] border-ink px-2 py-0.5 text-xs";

  if (normalized === "banked") {
    return (
      <span
        className={`inline-flex items-center gap-1.5 bg-banked-tint font-mono font-bold text-gemini-violet ${sizeClass}`}
      >
        <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{fullLabel}</span>
      </span>
    );
  }

  if (normalized === "both") {
    return (
      <span
        className={`badge-reset-both inline-flex items-center gap-1.5 font-mono font-bold text-white ${sizeClass}`}
      >
        <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{fullLabel}</span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 bg-gemini-tint font-mono font-bold text-gemini-blue ${sizeClass}`}
    >
      <Zap className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{fullLabel}</span>
    </span>
  );
}

interface ResetPlanBadgeProps {
  plans?: readonly string[];
  locale: Locale;
  size?: "sm" | "hero";
}

export function ResetPlanBadge({
  plans,
  locale,
  size = "sm",
}: ResetPlanBadgeProps) {
  const label = formatResetPlanBadge(plans, locale);
  if (!label) {
    return null;
  }

  const sizeClass =
    size === "hero"
      ? "rounded-lg border-2 border-ink px-2.5 py-1 text-xs uppercase tracking-wider"
      : "rounded-md border-[1.5px] border-ink px-2 py-0.5 text-xs";

  return (
    <span
      className={`inline-flex items-center gap-1.5 bg-plan-pill font-mono font-bold text-ink ${sizeClass}`}
    >
      <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
