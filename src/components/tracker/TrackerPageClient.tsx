"use client";

import { useRouter } from "next/navigation";
import {
  startTransition,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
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
import { MS_PER_MINUTE, resolveTimeZone } from "@/lib/datetime";
import { buildDynamicHeatmap } from "@/lib/heatmap";
import { getDictionary } from "@/lib/i18n";
import { computeHeroState, includeCurrentWait } from "@/lib/metrics";
import {
  createPushRefreshController,
  type PushRefreshController,
} from "@/lib/push-refresh";
import type {
  Locale,
  PublicTrackerHomeData,
  ResetFeedItem,
  TimezoneMode,
} from "@/lib/types";
import { FloatingNotesDock } from "./FloatingNotesDock";
import { HeroStatusCard } from "./HeroStatusCard";
import { KeyMetricsStrip } from "./KeyMetricsStrip";
import { ResetAnnouncementsFeed } from "./ResetAnnouncementsFeed";
import { ResetHeatmap } from "./ResetHeatmap";
import { ShareResetDialog, type ShareTarget } from "./ShareResetDialog";
import { StickyNotesWall } from "./StickyNotesWall";
import { TrackerFooter } from "./TrackerFooter";
import { TrackerHeader } from "./TrackerHeader";

interface TrackerPageClientProps {
  initialData: PublicTrackerHomeData;
}

export function TrackerPageClient({ initialData }: TrackerPageClientProps) {
  const router = useRouter();
  const [currentTime, setCurrentTime] = useState<number | null>(null);
  const [isWriteNoteOpen, setIsWriteNoteOpen] = useState(false);
  const [shareTarget, setShareTarget] = useState<ShareTarget | null>(null);
  const [shareSessionCount, setShareSessionCount] = useState(0);
  const [notesTotalCount, setNotesTotalCount] = useState(
    initialData.notesPreview.totalCount,
  );
  const pushRefreshControllerRef = useRef<PushRefreshController | null>(null);
  const initialGeneratedAtRef = useRef(initialData.generatedAt);
  const isDialogOpen = isWriteNoteOpen || shareTarget !== null;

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
    pushRefreshControllerRef.current?.setDialogOpen(isDialogOpen);
  }, [isDialogOpen]);

  useEffect(() => {
    const generatedAtMs = Date.parse(initialData.generatedAt);
    if (Number.isFinite(generatedAtMs)) {
      pushRefreshControllerRef.current?.markFresh(generatedAtMs);
    }
  }, [initialData.generatedAt]);

  const handleLocaleChange = (nextLocale: Locale) => {
    setClientLocalePreference(nextLocale);
  };

  const handleTimezoneModeChange = (nextMode: TimezoneMode) => {
    setClientTimezoneModePreference(nextMode);
  };

  const handleJumpToNotes = () => {
    const section = document.getElementById("community-notes");
    if (!section) {
      return;
    }

    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    section.scrollIntoView({
      behavior: prefersReducedMotion ? "auto" : "smooth",
      block: "start",
    });
  };

  const dict = getDictionary(locale);
  const activeTimeZone = resolveTimeZone(timezoneMode, browserTimeZone);
  const referenceNow = new Date(currentTime ?? initialData.generatedAt);

  const heatmap = buildDynamicHeatmap({
    resets: initialData.heatmapResets,
    trackingStartedAt: initialData.syncStatus.trackingStartedAt,
    timeZone: activeTimeZone,
    locale,
    now: referenceNow,
  });

  const latestReset = initialData.feed.items[0] ?? null;
  const heroState = computeHeroState(latestReset?.resetAt, referenceNow);
  const currentMetrics = includeCurrentWait(
    initialData.historicalMetrics,
    latestReset?.resetAt,
    referenceNow,
  );

  const openShareModal = (mode: "hero" | "item", reset: ResetFeedItem) => {
    const nextSession = shareSessionCount + 1;
    setShareSessionCount(nextSession);
    setShareTarget({
      mode,
      reset,
      gapMinutesFromPrevious: reset.gapMinutesFromPrevious,
      sessionKey: nextSession,
    });
  };

  return (
    <div
      lang={locale}
      className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12"
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2"
      >
        {dict.header.skipToContent}
      </a>
      <TrackerHeader
        dict={dict}
        locale={locale}
        onLocaleChange={handleLocaleChange}
        lastCheckedAt={
          initialData.syncStatus.lastSucceededAt ??
          initialData.syncStatus.lastCheckedAt
        }
        initialSiteLoveCount={initialData.siteLoveCount}
        now={referenceNow}
      />

      <main id="main-content" tabIndex={-1} className="flex flex-col gap-6">
        <HeroStatusCard
          heroState={heroState}
          latestReset={latestReset}
          dict={dict}
          locale={locale}
          timeZone={activeTimeZone}
          now={referenceNow}
          onShare={
            latestReset ? () => openShareModal("hero", latestReset) : undefined
          }
        />

        <KeyMetricsStrip
          metrics={currentMetrics}
          dict={dict}
          locale={locale}
        />

        <ResetHeatmap
          heatmap={heatmap}
          dict={dict}
          locale={locale}
          timezoneMode={timezoneMode}
          timeZone={activeTimeZone}
          onTimezoneModeChange={handleTimezoneModeChange}
        />

        <ResetAnnouncementsFeed
          initialPage={initialData.feed}
          dict={dict}
          locale={locale}
          timeZone={activeTimeZone}
          onShareItem={(item) => openShareModal("item", item)}
        />

        <StickyNotesWall
          initialNotesPage={initialData.notesPreview}
          dict={dict}
          locale={locale}
          now={referenceNow}
          isDialogOpen={isWriteNoteOpen}
          onOpenDialog={() => setIsWriteNoteOpen(true)}
          onCloseDialog={() => setIsWriteNoteOpen(false)}
          onTotalCountChange={setNotesTotalCount}
        />
      </main>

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

      <FloatingNotesDock
        noteCount={notesTotalCount}
        dict={dict}
        onJumpToNotes={handleJumpToNotes}
        onOpenWriteDialog={() => setIsWriteNoteOpen(true)}
      />

      <TrackerFooter
        dict={dict}
        locale={locale}
        onLocaleChange={handleLocaleChange}
      />
    </div>
  );
}
