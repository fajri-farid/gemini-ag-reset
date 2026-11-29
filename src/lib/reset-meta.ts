import type {
  ClassifierResetKind,
  Locale,
  ResetEvidence,
  ResetKind,
} from "./types";

export const KNOWN_RESET_PLANS = ["pro", "ultra", "payg"] as const;
export type KnownResetPlan = (typeof KNOWN_RESET_PLANS)[number];

const KNOWN_PLAN_ORDER = new Map<string, number>(
  KNOWN_RESET_PLANS.map((plan, index) => [plan, index]),
);

const KNOWN_PLAN_LABELS: Record<KnownResetPlan, string> = {
  pro: "Pro",
  ultra: "Ultra",
  payg: "PAYG",
};

const IGNORED_PLAN_TOKENS = new Set([
  "all",
  "all plans",
  "all-plans",
  "everyone",
  "paid",
  "paid plans",
  "paid-plans",
  "free",
  "none",
]);

const MAX_RESET_PLANS = 5;
const MAX_PLAN_TOKEN_LENGTH = 24;

export function normalizeResetKind(input: unknown): ResetKind {
  if (input === "banked" || input === "both") {
    return input;
  }
  return "regular";
}

export function normalizeClassifierResetKind(
  input: unknown,
  isReset: boolean,
): ClassifierResetKind {
  if (!isReset || input === "none") {
    return "none";
  }
  return normalizeResetKind(input);
}

export function normalizeResetPlans(input: unknown): string[] {
  if (!Array.isArray(input)) {
    return [];
  }

  const unique = new Set<string>();
  for (const raw of input) {
    if (typeof raw !== "string") {
      continue;
    }

    const cleaned = raw
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ");
    if (!cleaned || cleaned.length > MAX_PLAN_TOKEN_LENGTH) {
      continue;
    }
    if (IGNORED_PLAN_TOKENS.has(cleaned)) {
      continue;
    }
    if (!/^[a-z0-9][a-z0-9 _+-]*$/.test(cleaned)) {
      continue;
    }

    unique.add(cleaned);
    if (unique.size >= MAX_RESET_PLANS) {
      break;
    }
  }

  return Array.from(unique).sort((a, b) => {
    const orderA = KNOWN_PLAN_ORDER.get(a);
    const orderB = KNOWN_PLAN_ORDER.get(b);
    if (orderA !== undefined && orderB !== undefined) {
      return orderA - orderB;
    }
    if (orderA !== undefined) {
      return -1;
    }
    if (orderB !== undefined) {
      return 1;
    }
    return a.localeCompare(b);
  });
}

export function formatSinglePlanName(plan: string): string {
  const normalized = plan.trim().toLowerCase();
  if (normalized in KNOWN_PLAN_LABELS) {
    return KNOWN_PLAN_LABELS[normalized as KnownResetPlan];
  }
  if (!normalized) {
    return "";
  }
  return normalized
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((part) => `${part[0].toUpperCase()}${part.slice(1)}`)
    .join(" ");
}

export function formatResetPlanBadge(
  plans: readonly string[] | undefined,
  locale: Locale,
): string | null {
  const normalized = normalizeResetPlans(plans);
  if (normalized.length === 0) {
    return null;
  }

  const displayNames = normalized.map(formatSinglePlanName);
  if (displayNames.length === 1) {
    return locale === "id"
      ? `Khusus ${displayNames[0]}`
      : `${displayNames[0]} only`;
  }
  if (displayNames.length === 2) {
    return `${displayNames[0]} & ${displayNames[1]}`;
  }
  return displayNames.join(" · ");
}

export function formatResetKindLabel(
  kind: ResetKind | undefined,
  locale: Locale,
): string {
  const normalized = normalizeResetKind(kind);
  if (normalized === "banked") {
    return "Banked";
  }
  if (normalized === "both") {
    return locale === "id" ? "Reguler + Banked" : "Regular + Banked";
  }
  return locale === "id" ? "Reguler" : "Regular";
}

export function hasBankedResetKind(kind: ResetKind | undefined): boolean {
  const normalized = normalizeResetKind(kind);
  return normalized === "banked" || normalized === "both";
}

export function resolveCellVisualKind(
  resets: readonly Pick<ResetEvidence, "kind">[],
): "none" | ResetKind {
  if (resets.length === 0) {
    return "none";
  }

  let hasRegular = false;
  let hasBanked = false;

  for (const item of resets) {
    const kind = normalizeResetKind(item.kind);
    if (kind === "both") {
      return "both";
    }
    if (kind === "banked") {
      hasBanked = true;
    } else {
      hasRegular = true;
    }
    if (hasRegular && hasBanked) {
      return "both";
    }
  }

  return hasBanked ? "banked" : "regular";
}
