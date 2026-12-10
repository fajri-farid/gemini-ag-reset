export const PUSH_REFRESH_MESSAGE_TYPE = "GEMINI_RESET_PUSH";
export const PUSH_REFRESH_JITTER_MIN_MS = 1_000;
export const PUSH_REFRESH_JITTER_MAX_MS = 4_000;
export const PUSH_REFRESH_DEDUPE_WINDOW_MS = 3_000;
export const PUSH_REFRESH_STALE_AFTER_MS = 5 * 60_000;

export type PushRefreshSource = "push" | "click";

export function parsePushRefreshMessage(
  data: unknown,
): PushRefreshSource | null {
  if (!data || typeof data !== "object") {
    return null;
  }

  const record = data as Record<string, unknown>;
  if (record.type !== PUSH_REFRESH_MESSAGE_TYPE) {
    return null;
  }

  if (record.source === "push" || record.source === "click") {
    return record.source;
  }

  return null;
}

export function getPushRefreshDelayMs(
  source: PushRefreshSource,
  random: () => number = Math.random,
): number {
  if (source === "click") {
    return 0;
  }

  const clamped = Math.min(Math.max(random(), 0), 1);
  return Math.round(
    PUSH_REFRESH_JITTER_MIN_MS +
      clamped * (PUSH_REFRESH_JITTER_MAX_MS - PUSH_REFRESH_JITTER_MIN_MS),
  );
}

export interface PushRefreshControllerOptions {
  onRefresh: () => void;
  now?: () => number;
  random?: () => number;
  dedupeWindowMs?: number;
  staleAfterMs?: number;
  initialHidden?: boolean;
  initialFreshAtMs?: number;
  scheduleTimeout?: (fn: () => void, delayMs: number) => ReturnType<typeof setTimeout>;
  clearScheduledTimeout?: (id: ReturnType<typeof setTimeout>) => void;
}

export interface PushRefreshController {
  handleMessage: (data: unknown) => void;
  setDialogOpen: (isOpen: boolean) => void;
  setDocumentHidden: (isHidden: boolean) => void;
  markFresh: (timestampMs?: number) => void;
  dispose: () => void;
}

export function createPushRefreshController(
  options: PushRefreshControllerOptions,
): PushRefreshController {
  const {
    onRefresh,
    now = Date.now,
    random = Math.random,
    dedupeWindowMs = PUSH_REFRESH_DEDUPE_WINDOW_MS,
    staleAfterMs = PUSH_REFRESH_STALE_AFTER_MS,
    initialHidden = false,
    initialFreshAtMs,
    scheduleTimeout = (fn, delayMs) => setTimeout(fn, delayMs),
    clearScheduledTimeout = (id) => clearTimeout(id),
  } = options;

  let isDialogOpen = false;
  let isDocumentHidden = initialHidden;
  let pendingRefresh = false;
  let queuedTimer: ReturnType<typeof setTimeout> | null = null;
  let lastRefreshedAt: number | null = null;
  let lastFreshAt =
    typeof initialFreshAtMs === "number" && Number.isFinite(initialFreshAtMs)
      ? initialFreshAtMs
      : now();
  let disposed = false;

  const clearQueuedTimer = () => {
    if (queuedTimer !== null) {
      clearScheduledTimeout(queuedTimer);
      queuedTimer = null;
    }
  };

  const isDeferred = () => isDialogOpen || isDocumentHidden;

  const isWithinDedupeWindow = () =>
    lastRefreshedAt !== null && now() - lastRefreshedAt < dedupeWindowMs;

  const triggerRefreshNow = () => {
    if (disposed || isWithinDedupeWindow()) {
      return;
    }

    if (isDeferred()) {
      pendingRefresh = true;
      return;
    }

    const refreshedAt = now();
    pendingRefresh = false;
    lastRefreshedAt = refreshedAt;
    lastFreshAt = Math.max(lastFreshAt, refreshedAt);
    onRefresh();
  };

  const flushIfReady = () => {
    if (!isDeferred() && pendingRefresh) {
      pendingRefresh = false;
      triggerRefreshNow();
    }
  };

  return {
    handleMessage(data: unknown) {
      if (disposed) {
        return;
      }

      const source = parsePushRefreshMessage(data);
      if (!source || isWithinDedupeWindow()) {
        return;
      }

      if (source === "click") {
        clearQueuedTimer();
        triggerRefreshNow();
        return;
      }

      if (isDeferred()) {
        clearQueuedTimer();
        pendingRefresh = true;
        return;
      }

      if (queuedTimer !== null) {
        return;
      }

      const delayMs = getPushRefreshDelayMs("push", random);
      queuedTimer = scheduleTimeout(() => {
        queuedTimer = null;
        triggerRefreshNow();
      }, delayMs);
    },

    setDialogOpen(nextOpen: boolean) {
      isDialogOpen = nextOpen;
      flushIfReady();
    },

    setDocumentHidden(nextHidden: boolean) {
      const wasHidden = isDocumentHidden;
      isDocumentHidden = nextHidden;

      if (nextHidden) {
        if (queuedTimer !== null) {
          clearQueuedTimer();
          pendingRefresh = true;
        }
        return;
      }

      if (pendingRefresh) {
        flushIfReady();
        return;
      }

      if (wasHidden && staleAfterMs > 0 && now() - lastFreshAt >= staleAfterMs) {
        triggerRefreshNow();
      }
    },

    markFresh(timestampMs?: number) {
      const candidate =
        typeof timestampMs === "number" && Number.isFinite(timestampMs)
          ? timestampMs
          : now();
      if (candidate > lastFreshAt) {
        lastFreshAt = candidate;
      }
    },

    dispose() {
      disposed = true;
      pendingRefresh = false;
      clearQueuedTimer();
    },
  };
}
