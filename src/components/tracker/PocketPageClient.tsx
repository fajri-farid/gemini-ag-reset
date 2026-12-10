"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  startTransition,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  ArrowUpRight,
  BadgeCheck,
  Clock,
  Globe,
  Layers,
  LayoutGrid,
  RefreshCw,
  Share2,
  Sparkles,
  Zap,
} from "lucide-react";
import { siteConfig } from "@/config/site";
import {
  emptySubscribe,
  getClientBrowserZoneSnapshot,
  getClientLocaleSnapshot,
  getClientTimezoneModeSnapshot,
  getServerBrowserZoneSnapshot,
  getServerLocaleSnapshot,
  getServerTimezoneModeSnapshot,
  setClientLocalePreference,
  setClientTimezoneModePreference,
  subscribePrefs,
} from "@/lib/client-prefs";
import {
  formatDateKeyLabel,
  formatDaysMetric,
  formatRelativeTime,
  formatShortMinutesAgo,
  formatTimestamp,
  MS_PER_DAY,
  MS_PER_MINUTE,
  resolveTimeZone,
} from "@/lib/datetime";
import { getDictionary } from "@/lib/i18n";
import { computeHeroState, includeCurrentWait } from "@/lib/metrics";
import { buildRecentDaysStrip, type PocketDayCell } from "@/lib/pocket";
import {
  createPushRefreshController,
  type PushRefreshController,
} from "@/lib/push-refresh";
import { normalizeResetKind } from "@/lib/reset-meta";
import { VARUN_AVATAR_PUBLIC_PATH } from "@/lib/share-params";
import type {
  Locale,
  PublicTrackerHomeData,
  ResetFeedItem,
} from "@/lib/types";
import { PushNotifyButton } from "./PushNotifyButton";
import { ResetKindBadge, ResetPlanBadge } from "./ResetMetaBadges";
import { SharePlatformLogo } from "./share-platform-logos";
import { ShareResetDialog, type ShareTarget } from "./ShareResetDialog";

interface PocketPageClientProps {
  initialData: PublicTrackerHomeData;
}

function formatShortMonthDay(dateKey: string, locale: Locale): string {
  const date = new Date(`${dateKey}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) {
    return dateKey;
  }
  return new Intl.DateTimeFormat(locale === "id" ? "id-ID" : "en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
  }).format(date);
}

function getDayCellClasses(cell: PocketDayCell, isSelected: boolean): string {
  const base =
    "relative flex h-8 w-full items-center justify-center rounded-lg border-2 font-mono text-xs font-bold tabular-nums transition-colors";
  const ring = isSelected
    ? " ring-2 ring-ink ring-offset-2 ring-offset-surface"
    : cell.isToday
      ? " ring-2 ring-gemini-blue ring-offset-1 ring-offset-surface"
      : "";

  if (cell.isBeforeTracking) {
    return `${base} border-dashed border-heatmap-empty-border bg-transparent text-ink-muted/60${ring}`;
  }

  if (cell.visualKind === "regular") {
    return `${base} border-ink bg-gemini-blue text-white shadow-[2px_2px_0px_#111111]${ring}`;
  }
  if (cell.visualKind === "banked") {
    return `${base} border-ink bg-gemini-violet text-white shadow-[2px_2px_0px_#111111]${ring}`;
  }
  if (cell.visualKind === "both") {
    return `${base} border-ink heatmap-cell-both text-white shadow-[2px_2px_0px_#111111]${ring}`;
  }

  return `${base} border-heatmap-empty-border bg-heatmap-empty text-ink-muted hover:border-ink hover:text-ink${ring}`;
}

export function PocketPageClient({ initialData }: PocketPageClientProps) {
  const router = useRouter();
  const [currentTime, setCurrentTime] = useState<number | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [pushFeedback, setPushFeedback] = useState<string | null>(null);
  const [shareTarget, setShareTarget] = useState<ShareTarget | null>(null);
  const [shareSessionCount, setShareSessionCount] = useState(0);
  const [tweetMaxLines, setTweetMaxLines] = useState<number>(6);
  const tweetSlotRef = useRef<HTMLDivElement | null>(null);
  const tweetHeaderRef = useRef<HTMLDivElement | null>(null);
  const tweetTextRef = useRef<HTMLParagraphElement | null>(null);
  const pushRefreshControllerRef = useRef<PushRefreshController | null>(null);
  const initialGeneratedAtRef = useRef(initialData.generatedAt);

  const locale = useSyncExternalStore(
    subscribePrefs,
    getClientLocaleSnapshot,
    getServerLocaleSnapshot,
  );

  const timezoneMode = useSyncExternalStore(
    subscribePrefs,
    getClientTimezoneModeSnapshot,
    getServerTimezoneModeSnapshot,
  );

  const browserTimeZone = useSyncExternalStore(
    emptySubscribe,
    getClientBrowserZoneSnapshot,
    getServerBrowserZoneSnapshot,
  );

  useEffect(() => {
    const root = document.documentElement;
    const previousLocale = root.lang;
    root.lang = locale;
    return () => {
      root.lang = previousLocale;
    };
  }, [locale]);

  useEffect(() => {
    const updateClock = () => setCurrentTime(Date.now());
    const initialUpdate = window.setTimeout(updateClock, 0);
    const timer = window.setInterval(updateClock, MS_PER_MINUTE);
    return () => {
      window.clearTimeout(initialUpdate);
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const initialGeneratedAtMs = Date.parse(initialGeneratedAtRef.current);
    const controller = createPushRefreshController({
      initialHidden:
        typeof document !== "undefined" && document.visibilityState === "hidden",
      initialFreshAtMs: Number.isFinite(initialGeneratedAtMs)
        ? initialGeneratedAtMs
        : undefined,
      onRefresh: () => {
        startTransition(() => {
          router.refresh();
        });
      },
    });
    pushRefreshControllerRef.current = controller;

    const handleVisibilityChange = () => {
      controller.setDocumentHidden(document.visibilityState === "hidden");
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    const hasServiceWorker =
      typeof navigator !== "undefined" && "serviceWorker" in navigator;
    const handleMessage = (event: MessageEvent) => {
      controller.handleMessage(event.data);
    };
    if (hasServiceWorker) {
      navigator.serviceWorker.addEventListener("message", handleMessage);
    }

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (hasServiceWorker) {
        navigator.serviceWorker.removeEventListener("message", handleMessage);
      }
      controller.dispose();
      pushRefreshControllerRef.current = null;
    };
  }, [router]);

  useEffect(() => {
    pushRefreshControllerRef.current?.setDialogOpen(shareTarget !== null);
  }, [shareTarget]);

  useEffect(() => {
    const generatedAtMs = Date.parse(initialData.generatedAt);
    if (Number.isFinite(generatedAtMs)) {
      pushRefreshControllerRef.current?.markFresh(generatedAtMs);
    }
    const timer = window.setTimeout(() => setIsRefreshing(false), 300);
    return () => window.clearTimeout(timer);
  }, [initialData.generatedAt]);

  useEffect(() => {
    const slotEl = tweetSlotRef.current;
    if (!slotEl || typeof ResizeObserver === "undefined") {
      return;
    }

    const recalculateLines = () => {
      const textEl = tweetTextRef.current;
      const headerHeight = tweetHeaderRef.current?.offsetHeight ?? 36;
      // p-3 (24px) + gap-2 (8px) + border-2 (4px) + 2px shadow clearance
      const chromeHeight = headerHeight + 38;
      const availableForText = slotEl.clientHeight - chromeHeight;
      const computedLineHeight = textEl
        ? Number.parseFloat(window.getComputedStyle(textEl).lineHeight)
        : 22.75;
      const safeLineHeight =
        Number.isFinite(computedLineHeight) && computedLineHeight > 0
          ? computedLineHeight
          : 22.75;
      const nextLines = Math.max(
        2,
        Math.floor(availableForText / safeLineHeight),
      );
      setTweetMaxLines((prev) => (prev === nextLines ? prev : nextLines));
    };

    recalculateLines();
    const observer = new ResizeObserver(recalculateLines);
    observer.observe(slotEl);
    return () => observer.disconnect();
  }, [locale, selectedDateKey, pushFeedback]);

  const dict = getDictionary(locale);
  const activeTimeZone = resolveTimeZone(timezoneMode, browserTimeZone);
  const referenceNow = new Date(currentTime ?? initialData.generatedAt);

  const latestReset = initialData.feed.items[0] ?? null;
  const heroState = computeHeroState(latestReset?.resetAt, referenceNow);
  const currentMetrics = includeCurrentWait(
    initialData.historicalMetrics,
    latestReset?.resetAt,
    referenceNow,
  );

  const recentDays = buildRecentDaysStrip({
    resets: initialData.heatmapResets,
    trackingStartedAt: initialData.syncStatus.trackingStartedAt,
    timeZone: activeTimeZone,
    locale,
    now: referenceNow,
    days: 14,
  });

  const weekdayHeaders = recentDays.slice(0, 7);
  const firstDayKey = recentDays[0]?.dateKey;
  const lastDayKey = recentDays[recentDays.length - 1]?.dateKey;
  const rangeLabel =
    firstDayKey && lastDayKey
      ? `${formatShortMonthDay(firstDayKey, locale)} – ${formatShortMonthDay(lastDayKey, locale)}`
      : null;

  const selectedDay =
    recentDays.find((cell) => cell.dateKey === selectedDateKey) ?? null;

  const lastCheckedAt =
    initialData.syncStatus.lastSucceededAt ??
    initialData.syncStatus.lastCheckedAt;
  const statusText = lastCheckedAt
    ? `${dict.header.lastCheckedPrefix} ${formatShortMinutesAgo(lastCheckedAt, locale, referenceNow)}`
    : dict.header.neverChecked;

  const handleLocaleToggle = () => {
    const next: Locale = locale === "en" ? "id" : "en";
    setClientLocalePreference(next);
  };

  const handleTimezoneToggle = () => {
    setClientTimezoneModePreference(
      timezoneMode === "varun" ? "local" : "varun",
    );
  };

  const handleManualRefresh = () => {
    setIsRefreshing(true);
    startTransition(() => {
      router.refresh();
    });
    window.setTimeout(() => setIsRefreshing(false), 650);
  };

  const openShareModal = (reset: ResetFeedItem) => {
    const nextSession = shareSessionCount + 1;
    setShareSessionCount(nextSession);
    setShareTarget({
      mode: "hero",
      reset,
      gapMinutesFromPrevious: reset.gapMinutesFromPrevious,
      sessionKey: nextSession,
    });
  };

  const isRecent = heroState === "reset_recently";
  const latestKind = normalizeResetKind(latestReset?.kind);
  const relativeText = latestReset
    ? formatRelativeTime(latestReset.resetAt, locale, referenceNow)
    : dict.hero.emptyTitle;
  const formattedTime = latestReset
    ? formatTimestamp(latestReset.resetAt, locale, activeTimeZone)
    : null;
  const tweetSnippet =
    latestReset?.tweetText.trim() || dict.hero.noSummaryFallback;

  const elapsedDays = latestReset
    ? Math.max(
        0,
        (referenceNow.getTime() - Date.parse(latestReset.resetAt)) / MS_PER_DAY,
      )
    : null;
  const avgDays = currentMetrics.avgIntervalDays;
  const showPaceBar =
    elapsedDays !== null &&
    Number.isFinite(elapsedDays) &&
    avgDays !== null &&
    avgDays > 0;
  const paceRatio = showPaceBar ? Math.min(1.5, elapsedDays / avgDays) : 0;
  const pacePercent = Math.min(100, Math.round((paceRatio / 1.25) * 100));
  const isPastAverage = showPaceBar && elapsedDays >= avgDays;

  const surfaceClass =
    heroState === "empty" || !isRecent
      ? "bg-surface"
      : latestKind === "banked"
        ? "bg-banked-tint"
        : latestKind === "both"
          ? "bg-gemini-tint"
          : "bg-reset-live-bg";

  const statusBadgeClass =
    heroState === "empty" || !isRecent
      ? "bg-surface-muted text-ink"
      : latestKind === "banked"
        ? "bg-gemini-violet text-white"
        : latestKind === "both"
          ? "badge-reset-both text-white"
          : "bg-reset-live text-white";

  const statusBadgeText =
    heroState === "empty"
      ? dict.hero.emptyBadge
      : !isRecent
        ? dict.hero.waitingBadge
        : latestKind === "banked"
          ? dict.hero.bankedResetBadge
          : latestKind === "both"
            ? dict.hero.bothResetBadge
            : dict.hero.resetRecentlyBadge;

  const helperNote = !isRecent
    ? null
    : latestKind === "banked"
      ? dict.hero.bankedHelper
      : latestKind === "both"
        ? dict.hero.bothHelper
        : null;

  return (
    <div
      lang={locale}
      className="mx-auto flex h-dvh w-full max-w-md flex-col justify-between gap-2.5 overflow-hidden pt-[max(0.75rem,env(safe-area-inset-top,0px))] pr-[max(1rem,env(safe-area-inset-right,0px))] pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] pl-[max(1rem,env(safe-area-inset-left,0px))]"
    >
      {/* Top compact bar */}
      <header className="flex shrink-0 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Link
            href="/"
            aria-label={`${siteConfig.name} — ${dict.pocket.fullViewCta}`}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border-2 border-ink bg-surface p-1.5 shadow-[2px_2px_0px_#111111]"
          >
            <Image
              src="/gemini logo.webp"
              alt=""
              width={22}
              height={22}
              loading="eager"
              className="h-5 w-5 object-contain"
              aria-hidden="true"
            />
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="text-balance text-base font-extrabold tracking-tight text-ink">
                {siteConfig.name}
              </h1>
              <span className="rounded-md border border-ink bg-gemini-tint px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wider text-gemini-blue">
                {dict.pocket.badge}
              </span>
            </div>
            <p className="flex items-center gap-1.5 font-mono text-[11px] font-medium text-ink-muted">
              <span
                className="h-2 w-2 shrink-0 rounded-full border border-ink bg-reset-live"
                aria-hidden="true"
              />
              <span className="truncate">{statusText}</span>
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={handleManualRefresh}
            aria-label={dict.pocket.refreshLabel}
            title={dict.pocket.refreshLabel}
            className="neo-interactive inline-flex h-11 w-11 items-center justify-center bg-surface text-ink hover:bg-gemini-tint"
          >
            <RefreshCw
              className={`h-4 w-4 ${isRefreshing ? "motion-safe:animate-spin" : ""}`}
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            onClick={handleLocaleToggle}
            aria-label={`${dict.header.languageSwitchLabel}: ${locale.toUpperCase()}`}
            className="neo-interactive inline-flex h-11 min-w-11 items-center justify-center bg-surface px-2.5 font-mono text-xs font-extrabold text-ink hover:bg-gemini-tint"
          >
            {locale.toUpperCase()}
          </button>
        </div>
      </header>

      {/* Main stacked content */}
      <main className="flex min-h-0 flex-1 flex-col justify-between gap-2.5">
        {/* Hero Status Card */}
        <section
          aria-labelledby="pocket-status-heading"
          className={`neo-card neo-dotted-grid flex min-h-0 flex-1 flex-col justify-between gap-3 p-4 ${surfaceClass}`}
        >
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <div
                className={`inline-flex items-center gap-1.5 rounded-lg border-2 border-ink px-2.5 py-1 font-mono text-xs font-bold tracking-wider ${statusBadgeClass}`}
              >
                {heroState === "empty" || !isRecent ? (
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                ) : latestKind === "banked" ? (
                  <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                ) : latestKind === "both" ? (
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{statusBadgeText}</span>
              </div>

              {latestReset && !isRecent && latestKind !== "regular" && (
                <ResetKindBadge
                  kind={latestKind}
                  locale={locale}
                  prefix={dict.hero.lastKindPrefix}
                  size="hero"
                />
              )}

              {latestReset && (
                <ResetPlanBadge
                  plans={latestReset.plans}
                  locale={locale}
                  size="hero"
                />
              )}
            </div>

            <button
              type="button"
              onClick={handleTimezoneToggle}
              aria-label={`${dict.heatmap.timezoneSwitchLabel}: ${
                timezoneMode === "varun"
                  ? dict.heatmap.varunTimeLabel
                  : dict.heatmap.localTimeLabel
              }`}
              className="neo-interactive inline-flex min-h-9 items-center gap-1 bg-surface px-2.5 py-1 font-mono text-[11px] font-bold text-ink hover:bg-gemini-tint"
            >
              <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {timezoneMode === "varun"
                  ? dict.pocket.varunShort
                  : dict.pocket.localShort}
              </span>
            </button>
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-2">
            <div className="shrink-0">
              <h2
                id="pocket-status-heading"
                className="text-balance text-[clamp(2rem,1.25rem+4.5vw,3.1rem)] leading-[1.06] font-extrabold tracking-tight text-ink tabular-nums"
              >
                {relativeText}
              </h2>

              {formattedTime && latestReset && (
                <time
                  dateTime={latestReset.resetAt}
                  className="mt-1 block font-mono text-xs font-semibold text-ink-muted"
                >
                  {formattedTime}
                </time>
              )}
            </div>

            {showPaceBar && (
              <div className="flex shrink-0 flex-col gap-1 pt-0.5">
                <div className="flex items-center justify-between font-mono text-[11px] font-semibold tabular-nums">
                  <span className="text-ink-muted">
                    {dict.pocket.waitPaceLabel}
                  </span>
                  <span
                    className={
                      isPastAverage
                        ? "font-bold text-gemini-violet"
                        : "font-bold text-gemini-blue"
                    }
                  >
                    {formatDaysMetric(elapsedDays, locale)}{" "}
                    {dict.pocket.elapsedLabel}
                  </span>
                </div>
                <div
                  className="h-2.5 w-full overflow-hidden rounded-full border-2 border-ink bg-surface-muted"
                  role="progressbar"
                  aria-label={dict.pocket.waitPaceLabel}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={pacePercent}
                >
                  <div
                    style={{ width: `${Math.max(8, pacePercent)}%` }}
                    className={`h-full transition-all ${
                      isPastAverage ? "bg-gemini-violet" : "bg-gemini-blue"
                    }`}
                  />
                </div>
              </div>
            )}

            {helperNote && (
              <p className="shrink-0 text-pretty font-mono text-xs font-semibold text-ink-muted">
                {helperNote}
              </p>
            )}

            <div
              ref={tweetSlotRef}
              className="flex min-h-0 flex-1 flex-col justify-center"
            >
              {latestReset ? (
                <div className="flex max-h-full flex-col gap-2 rounded-xl border-2 border-ink bg-surface/95 p-3 shadow-[2px_2px_0px_#111111]">
                  <div
                    ref={tweetHeaderRef}
                    className="flex shrink-0 items-center justify-between gap-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <Image
                        src={VARUN_AVATAR_PUBLIC_PATH}
                        alt={siteConfig.targetAccount.name}
                        width={32}
                        height={32}
                        className="h-8 w-8 shrink-0 rounded-full border-2 border-ink object-cover"
                      />
                      <div className="min-w-0 leading-tight">
                        <div className="flex items-center gap-1">
                          <span className="truncate text-xs font-extrabold text-ink">
                            {siteConfig.targetAccount.name}
                          </span>
                          <BadgeCheck
                            className="h-3.5 w-3.5 shrink-0 fill-gemini-blue text-white"
                            aria-hidden="true"
                          />
                        </div>
                        <span className="block truncate font-mono text-[11px] font-medium text-ink-muted">
                          {siteConfig.targetAccount.handle}
                        </span>
                      </div>
                    </div>
                    <span
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-ink/20 bg-surface-muted text-ink"
                      aria-hidden="true"
                    >
                      <SharePlatformLogo platform="x" />
                    </span>
                  </div>

                  <p
                    ref={tweetTextRef}
                    style={{
                      display: "-webkit-box",
                      WebkitBoxOrient: "vertical",
                      WebkitLineClamp: tweetMaxLines,
                    }}
                    className="overflow-hidden text-pretty text-sm leading-relaxed text-ink"
                  >
                    {tweetSnippet}
                  </p>
                </div>
              ) : (
                <p
                  ref={tweetTextRef}
                  style={{
                    display: "-webkit-box",
                    WebkitBoxOrient: "vertical",
                    WebkitLineClamp: tweetMaxLines,
                  }}
                  className="overflow-hidden text-pretty text-sm leading-relaxed text-ink"
                >
                  {dict.hero.emptyDescription}
                </p>
              )}
            </div>
          </div>

          <a
            href={
              latestReset
                ? latestReset.tweetUrl
                : siteConfig.targetAccount.profileUrl
            }
            target="_blank"
            rel="noopener noreferrer"
            className={`neo-interactive inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-2 px-4 py-2 text-sm font-bold ${
              isRecent || !latestReset
                ? "bg-gemini-blue text-white hover:bg-gemini-blue-hover"
                : "bg-surface text-ink hover:bg-gemini-tint"
            }`}
          >
            <span>
              {!latestReset
                ? dict.header.viewProfile
                : isRecent
                  ? dict.hero.viewTweetCta
                  : dict.hero.viewLastTweetCta}
            </span>
            <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </a>
        </section>

        {/* 3 Mini Metric Cards */}
        <section
          aria-label="Key reset metrics"
          className="grid shrink-0 grid-cols-3 gap-2"
        >
          <div className="neo-card flex flex-col justify-between gap-0.5 bg-surface px-3 py-2.5">
            <span className="font-mono text-[10px] font-bold tracking-wider text-ink-muted uppercase">
              {dict.metrics.totalResets}
            </span>
            <span className="font-mono text-xl leading-tight font-extrabold text-ink tabular-nums">
              {currentMetrics.total}
            </span>
          </div>

          <div className="neo-card flex flex-col justify-between gap-0.5 bg-surface px-3 py-2.5">
            <span className="font-mono text-[10px] font-bold tracking-wider text-ink-muted uppercase">
              {dict.pocket.avgShortLabel}
            </span>
            <span className="font-mono text-xl leading-tight font-extrabold text-gemini-blue tabular-nums">
              {formatDaysMetric(currentMetrics.avgIntervalDays, locale)}
            </span>
          </div>

          <div className="neo-card flex flex-col justify-between gap-0.5 bg-surface px-3 py-2.5">
            <span className="font-mono text-[10px] font-bold tracking-wider text-ink-muted uppercase">
              {dict.pocket.longestShortLabel}
            </span>
            <span className="font-mono text-xl leading-tight font-extrabold text-ink tabular-nums">
              {formatDaysMetric(currentMetrics.longestWaitDays, locale)}
            </span>
          </div>
        </section>

        {/* 14-Day Mini Grid (2 rows × 7 days) */}
        <section
          aria-label={dict.pocket.last14DaysLabel}
          className="neo-card flex shrink-0 flex-col gap-2 bg-surface px-3.5 py-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] font-bold tracking-wider text-ink-muted uppercase">
              {dict.pocket.last14DaysLabel}
            </span>
            {rangeLabel && (
              <span className="font-mono text-[11px] font-semibold text-ink-muted tabular-nums">
                {rangeLabel}
              </span>
            )}
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center">
            {weekdayHeaders.map((cell) => (
              <span
                key={`hdr-${cell.dateKey}`}
                className="font-mono text-[10px] font-semibold text-ink-muted"
              >
                {cell.weekdayShort}
              </span>
            ))}

            {recentDays.map((cell) => {
              const isSelected = selectedDateKey === cell.dateKey;
              const dateLabel = formatDateKeyLabel(cell.dateKey, locale);
              const countSummary = cell.hasReset
                ? cell.resetCount === 1
                  ? dict.pocket.selectedDayResetSingular
                  : `${cell.resetCount} ${dict.pocket.selectedDayResetPlural}`
                : dict.pocket.selectedDayNoReset;

              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  aria-pressed={isSelected}
                  aria-label={`${dateLabel} — ${countSummary}`}
                  onClick={() =>
                    setSelectedDateKey((prev) =>
                      prev === cell.dateKey ? null : cell.dateKey,
                    )
                  }
                  className={getDayCellClasses(cell, isSelected)}
                >
                  {cell.dayNumber}
                </button>
              );
            })}
          </div>

          {selectedDay && (
            <div className="flex items-center justify-between gap-2 rounded-lg border-2 border-ink bg-surface-muted px-2.5 py-1.5 font-mono text-[11px]">
              <span className="truncate font-semibold text-ink">
                {formatDateKeyLabel(selectedDay.dateKey, locale)} ·{" "}
                {selectedDay.hasReset
                  ? selectedDay.resetCount === 1
                    ? dict.pocket.selectedDayResetSingular
                    : `${selectedDay.resetCount} ${dict.pocket.selectedDayResetPlural}`
                  : dict.pocket.selectedDayNoReset}
              </span>
              {selectedDay.resets[0] && (
                <a
                  href={selectedDay.resets[0].tweetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex shrink-0 items-center gap-1 font-bold text-gemini-blue hover:underline"
                >
                  <span>{dict.heatmap.openTweetCta}</span>
                  <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
            </div>
          )}
        </section>
      </main>

      {/* Thumb-Zone Bottom Action Dock */}
      <footer className="flex shrink-0 flex-col gap-1.5">
        {pushFeedback && (
          <p
            role="status"
            className="text-pretty text-center font-mono text-[11px] font-medium text-ink-muted"
          >
            {pushFeedback}
          </p>
        )}

        <nav
          aria-label="Pocket actions"
          className="flex flex-wrap items-center gap-2"
        >
          <PushNotifyButton
            dict={dict}
            locale={locale}
            compact
            onFeedback={setPushFeedback}
          />

          {latestReset && (
            <button
              type="button"
              onClick={() => openShareModal(latestReset)}
              aria-label={dict.hero.shareCta}
              title={dict.hero.shareCta}
              className="neo-interactive inline-flex h-11 w-11 shrink-0 items-center justify-center bg-surface text-ink hover:bg-gemini-tint"
            >
              <Share2 className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          <Link
            href="/"
            className="neo-interactive inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 bg-surface px-3.5 py-2 font-mono text-xs font-bold text-ink hover:bg-gemini-tint"
          >
            <LayoutGrid className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{dict.pocket.fullViewCta}</span>
          </Link>
        </nav>
      </footer>

      <ShareResetDialog
        target={shareTarget}
        heroState={heroState}
        metrics={currentMetrics}
        heatmapResets={initialData.heatmapResets}
        trackingStartedAt={initialData.syncStatus.trackingStartedAt}
        dict={dict}
        locale={locale}
        timezoneMode={timezoneMode}
        browserTimeZone={browserTimeZone}
        now={referenceNow}
        onClose={() => setShareTarget(null)}
      />
    </div>
  );
}
