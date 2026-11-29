import { siteConfig } from "@/config/site";
import { formatDaysMetric, formatTimestamp } from "./datetime";
import { isFreshReset } from "./reset-announcement";
import {
  formatResetKindLabel,
  formatResetPlanBadge,
  normalizeResetKind,
} from "./reset-meta";
import { getSiteOrigin } from "./site-url";
import type {
  HeroState,
  Locale,
  ResetEvidence,
  TrackerMetrics,
} from "./types";

export interface ShareCopyInput {
  mode: "hero" | "item";
  heroState?: HeroState;
  reset: ResetEvidence;
  metrics: TrackerMetrics;
  locale: Locale;
  timeZone: string;
  now: Date;
  siteOrigin?: string;
}

export interface ShareCopyBundle {
  whatsappText: string;
  whatsappUrl: string;
  socialCaption: string;
  socialText: string;
  xIntentUrl: string;
  threadsIntentUrl: string;
  nativeShareTitle: string;
  nativeShareText: string;
  siteUrl: string;
}

/**
 * Collapses extra whitespace/newlines and truncates long tweet text cleanly.
 */
export function truncateTweetSnippet(text: string, maxChars: number): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) {
    return "";
  }
  if (normalized.length <= maxChars) {
    return normalized;
  }
  return `${normalized.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
}

function buildMetricsLine(metrics: TrackerMetrics, locale: Locale): string {
  const avg = formatDaysMetric(metrics.avgIntervalDays, locale);
  const longest = formatDaysMetric(metrics.longestWaitDays, locale);
  const breakdown = metrics.breakdown;

  let totalText = String(metrics.total);
  if (breakdown) {
    const parts = [
      `${breakdown.regular} ${locale === "id" ? "reguler" : "regular"}`,
      ...(breakdown.banked > 0 ? [`${breakdown.banked} banked`] : []),
      ...(breakdown.both > 0
        ? [`${breakdown.both} ${locale === "id" ? "keduanya" : "hybrid"}`]
        : []),
    ];
    totalText = `${metrics.total} (${parts.join(" · ")})`;
  }

  if (locale === "id") {
    return `Total reset: ${totalText} · Rata-rata jeda: ${avg} · Jeda terlama: ${longest}`;
  }
  return `Resets: ${totalText} · Avg interval: ${avg} · Longest wait: ${longest}`;
}

export function buildShareCopyBundle({
  mode,
  reset,
  metrics,
  locale,
  timeZone,
  now,
  siteOrigin,
}: ShareCopyInput): ShareCopyBundle {
  const origin = siteOrigin ?? getSiteOrigin();
  const formattedTime = formatTimestamp(reset.resetAt, locale, timeZone);
  const snippet = truncateTweetSnippet(reset.tweetText, 160);
  const handle = siteConfig.targetAccount.handle;
  const isOverview =
    mode === "hero" && !isFreshReset(reset.resetAt, now.getTime(), reset.kind);
  const isIndonesian = locale === "id";
  const kind = normalizeResetKind(reset.kind);
  const planBadge = formatResetPlanBadge(reset.plans, locale);
  const planSuffix = planBadge ? ` (${planBadge})` : "";
  const metaTags = [
    kind !== "regular" ? formatResetKindLabel(kind, locale) : null,
    planBadge,
  ].filter(Boolean);
  const metaSuffix = metaTags.length > 0 ? ` (${metaTags.join(" · ")})` : "";

  const freshTitle = isIndonesian
    ? kind === "banked"
      ? `Banked reset kuota Gemini di Antigravity baru hadir${planSuffix}!`
      : kind === "both"
        ? `Kuota Gemini di Antigravity baru di-reset + banked${planSuffix}!`
        : `Kuota Gemini di Antigravity baru di-reset${planSuffix}!`
    : kind === "banked"
      ? `A banked Gemini reset just dropped in Antigravity${planSuffix}!`
      : kind === "both"
        ? `Gemini quota just reset in Antigravity (+ banked)${planSuffix}!`
        : `Gemini quota in Antigravity just reset${planSuffix}!`;

  const archiveTitle = isIndonesian
    ? kind === "banked"
      ? `Arsip banked reset kuota Gemini di Antigravity${planSuffix}`
      : kind === "both"
        ? `Arsip reset + banked kuota Gemini di Antigravity${planSuffix}`
        : `Arsip reset kuota Gemini di Antigravity${planSuffix}`
    : kind === "banked"
      ? `From the archive: Banked Gemini reset in Antigravity${planSuffix}`
      : kind === "both"
        ? `From the archive: Gemini reset + banked drop in Antigravity${planSuffix}`
        : `From the archive: Gemini quota reset in Antigravity${planSuffix}`;

  const copy = isIndonesian
    ? {
        fresh: freshTitle,
        overview: "Kapan kuota Gemini di Antigravity terakhir di-reset?",
        archive: archiveTitle,
        lastReset: "Reset terakhir tercatat",
        source: "Unggahan asli",
        tracker: "Cek riwayat dan pola reset di Gemini Resets.",
      }
    : {
        fresh: freshTitle,
        overview: "When did Gemini quota in Antigravity last reset?",
        archive: archiveTitle,
        lastReset: "Last recorded reset",
        source: "Original post",
        tracker: "See reset history and patterns on Gemini Resets.",
      };
  const heroTitle = isOverview ? copy.overview : copy.fresh;
  const title = mode === "item" ? copy.archive : heroTitle;
  const dateLine = isOverview
    ? `${copy.lastReset}: ${formattedTime}${metaSuffix}`
    : formattedTime;
  const sourceLine = `${copy.source}: ${reset.tweetUrl}`;
  const excerpt = snippet ? `"${snippet}" — ${handle}` : null;
  const details = isOverview ? buildMetricsLine(metrics, locale) : excerpt;
  const whatsappText = [
    `*${title}*`,
    dateLine,
    ...(details ? [details] : []),
    "",
    sourceLine,
    "",
    copy.tracker,
    origin,
  ].join("\n");
  const socialCaption = [`${title}\n${dateLine}`, sourceLine, copy.tracker].join(
    "\n\n",
  );
  const socialText = `${socialCaption}\n${origin}`;

  return {
    whatsappText,
    whatsappUrl: `https://wa.me/?text=${encodeURIComponent(whatsappText)}`,
    socialCaption,
    socialText,
    xIntentUrl: `https://x.com/intent/tweet?text=${encodeURIComponent(socialCaption)}&url=${encodeURIComponent(origin)}`,
    threadsIntentUrl: `https://www.threads.com/intent/post?text=${encodeURIComponent(socialText)}`,
    nativeShareTitle: title,
    nativeShareText: socialCaption,
    siteUrl: origin,
  };
}
