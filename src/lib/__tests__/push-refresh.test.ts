import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createPushRefreshController,
  getPushRefreshDelayMs,
  parsePushRefreshMessage,
  PUSH_REFRESH_JITTER_MAX_MS,
  PUSH_REFRESH_JITTER_MIN_MS,
  PUSH_REFRESH_MESSAGE_TYPE,
  PUSH_REFRESH_STALE_AFTER_MS,
} from "@/lib/push-refresh";
import { mergeFreshResetFeedPage } from "@/lib/reset-feed";
import type { ResetFeedItem, ResetFeedPage } from "@/lib/types";

function makeFeedItem(id: string, resetAt: string): ResetFeedItem {
  return {
    tweetId: id,
    tweetUrl: `https://x.com/_mohansolo/status/${id}`,
    tweetText: `Reset ${id}`,
    resetAt,
    kind: "regular",
    plans: [],
    gapMinutesFromPrevious: 1440,
  };
}

describe("push-refresh helpers", () => {
  it("parses only valid GEMINI_RESET_PUSH messages", () => {
    expect(
      parsePushRefreshMessage({ type: PUSH_REFRESH_MESSAGE_TYPE, source: "push" }),
    ).toBe("push");
    expect(
      parsePushRefreshMessage({ type: PUSH_REFRESH_MESSAGE_TYPE, source: "click" }),
    ).toBe("click");
    expect(
      parsePushRefreshMessage({ type: PUSH_REFRESH_MESSAGE_TYPE, source: "other" }),
    ).toBeNull();
    expect(parsePushRefreshMessage({ type: "OTHER", source: "push" })).toBeNull();
    expect(parsePushRefreshMessage(null)).toBeNull();
  });

  it("returns 0ms for click and clamped 1-4s jitter for push", () => {
    expect(getPushRefreshDelayMs("click", () => 0.9)).toBe(0);
    expect(getPushRefreshDelayMs("push", () => 0)).toBe(PUSH_REFRESH_JITTER_MIN_MS);
    expect(getPushRefreshDelayMs("push", () => 1)).toBe(PUSH_REFRESH_JITTER_MAX_MS);
    expect(getPushRefreshDelayMs("push", () => 0.5)).toBe(2_500);
    expect(getPushRefreshDelayMs("push", () => -5)).toBe(PUSH_REFRESH_JITTER_MIN_MS);
    expect(getPushRefreshDelayMs("push", () => 5)).toBe(PUSH_REFRESH_JITTER_MAX_MS);
  });
});

describe("createPushRefreshController", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-29T10:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("schedules a jittered refresh on push and cancels it if click arrives first", () => {
    const onRefresh = vi.fn();
    const controller = createPushRefreshController({
      onRefresh,
      random: () => 0.5, // 2500ms
    });

    controller.handleMessage({ type: PUSH_REFRESH_MESSAGE_TYPE, source: "push" });
    vi.advanceTimersByTime(1_000);
    expect(onRefresh).not.toHaveBeenCalled();

    controller.handleMessage({ type: PUSH_REFRESH_MESSAGE_TYPE, source: "click" });
    expect(onRefresh).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(5_000);
    expect(onRefresh).toHaveBeenCalledTimes(1);
    controller.dispose();
  });

  it("suppresses duplicate refreshes inside the dedupe window", () => {
    const onRefresh = vi.fn();
    const controller = createPushRefreshController({
      onRefresh,
      random: () => 0, // 1000ms
    });

    controller.handleMessage({ type: PUSH_REFRESH_MESSAGE_TYPE, source: "push" });
    vi.advanceTimersByTime(1_000);
    expect(onRefresh).toHaveBeenCalledTimes(1);

    // Click right after push already refreshed should not double-refresh
    vi.advanceTimersByTime(1_000);
    controller.handleMessage({ type: PUSH_REFRESH_MESSAGE_TYPE, source: "click" });
    expect(onRefresh).toHaveBeenCalledTimes(1);

    // After dedupe window (3000ms), another click refreshes again
    vi.advanceTimersByTime(2_500);
    controller.handleMessage({ type: PUSH_REFRESH_MESSAGE_TYPE, source: "click" });
    expect(onRefresh).toHaveBeenCalledTimes(2);
    controller.dispose();
  });

  it("defers refresh while a dialog is open and flushes once closed", () => {
    const onRefresh = vi.fn();
    const controller = createPushRefreshController({
      onRefresh,
      random: () => 0,
    });

    controller.setDialogOpen(true);
    controller.handleMessage({ type: PUSH_REFRESH_MESSAGE_TYPE, source: "push" });
    vi.advanceTimersByTime(5_000);
    expect(onRefresh).not.toHaveBeenCalled();

    controller.setDialogOpen(false);
    expect(onRefresh).toHaveBeenCalledTimes(1);
    controller.dispose();
  });

  it("clears pending timers on dispose", () => {
    const onRefresh = vi.fn();
    const controller = createPushRefreshController({
      onRefresh,
      random: () => 0.5,
    });

    controller.handleMessage({ type: PUSH_REFRESH_MESSAGE_TYPE, source: "push" });
    controller.dispose();
    vi.advanceTimersByTime(5_000);
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it("defers push refresh while tab is hidden and flushes when visible again", () => {
    const onRefresh = vi.fn();
    const controller = createPushRefreshController({
      onRefresh,
      initialHidden: true,
      random: () => 0,
    });

    controller.handleMessage({ type: PUSH_REFRESH_MESSAGE_TYPE, source: "push" });
    vi.advanceTimersByTime(10_000);
    expect(onRefresh).not.toHaveBeenCalled();

    controller.setDocumentHidden(false);
    expect(onRefresh).toHaveBeenCalledTimes(1);

    // Click immediately after visibility flush should be deduped
    controller.handleMessage({ type: PUSH_REFRESH_MESSAGE_TYPE, source: "click" });
    expect(onRefresh).toHaveBeenCalledTimes(1);
    controller.dispose();
  });

  it("cancels queued jitter timer when tab hides and waits until dialog closes and tab is visible", () => {
    const onRefresh = vi.fn();
    const controller = createPushRefreshController({
      onRefresh,
      random: () => 0.5, // 2500ms
    });

    controller.handleMessage({ type: PUSH_REFRESH_MESSAGE_TYPE, source: "push" });
    vi.advanceTimersByTime(500);
    controller.setDocumentHidden(true);
    controller.setDialogOpen(true);

    vi.advanceTimersByTime(5_000);
    expect(onRefresh).not.toHaveBeenCalled();

    // Returning to tab while dialog is still open keeps refresh deferred
    controller.setDocumentHidden(false);
    expect(onRefresh).not.toHaveBeenCalled();

    // Closing dialog finally flushes the deferred refresh
    controller.setDialogOpen(false);
    expect(onRefresh).toHaveBeenCalledTimes(1);
    controller.dispose();
  });

  it("refreshes a stale non-subscriber tab when returning from hidden after staleAfterMs", () => {
    const onRefresh = vi.fn();
    const controller = createPushRefreshController({
      onRefresh,
      staleAfterMs: PUSH_REFRESH_STALE_AFTER_MS,
    });

    controller.setDocumentHidden(true);
    vi.advanceTimersByTime(PUSH_REFRESH_STALE_AFTER_MS - 1_000);
    controller.setDocumentHidden(false);
    expect(onRefresh).not.toHaveBeenCalled();

    controller.setDocumentHidden(true);
    vi.advanceTimersByTime(2_000);
    controller.setDocumentHidden(false);
    expect(onRefresh).toHaveBeenCalledTimes(1);

    // Returning again right away does not re-trigger because lastFreshAt was updated
    controller.setDocumentHidden(true);
    vi.advanceTimersByTime(10_000);
    controller.setDocumentHidden(false);
    expect(onRefresh).toHaveBeenCalledTimes(1);

    // Advancing fresh timestamp via markFresh resets the staleness clock
    vi.advanceTimersByTime(PUSH_REFRESH_STALE_AFTER_MS - 5_000);
    controller.markFresh(Date.now());
    controller.setDocumentHidden(true);
    vi.advanceTimersByTime(60_000);
    controller.setDocumentHidden(false);
    expect(onRefresh).toHaveBeenCalledTimes(1);
    controller.dispose();
  });
});

describe("mergeFreshResetFeedPage", () => {
  it("returns freshFirstPage directly when no extra items were loaded", () => {
    const fresh: ResetFeedPage = {
      items: [makeFeedItem("2", "2026-11-29T10:00:00Z")],
      nextCursor: { tweetId: "2", resetAt: "2026-11-29T10:00:00Z" },
    };

    expect(mergeFreshResetFeedPage(fresh, [], undefined)).toBe(fresh);
  });

  it("prepends newly arrived resets while keeping older loaded items and cursor", () => {
    const fresh: ResetFeedPage = {
      items: [
        makeFeedItem("3", "2026-11-29T12:00:00Z"),
        makeFeedItem("2", "2026-11-28T12:00:00Z"),
      ],
      nextCursor: { tweetId: "2", resetAt: "2026-11-28T12:00:00Z" },
    };
    const extraItems = [
      makeFeedItem("2", "2026-11-28T12:00:00Z"),
      makeFeedItem("1", "2026-11-27T12:00:00Z"),
    ];
    const loadedNextCursor = { tweetId: "1", resetAt: "2026-11-27T12:00:00Z" };

    const merged = mergeFreshResetFeedPage(fresh, extraItems, loadedNextCursor);
    expect(merged.items.map((item) => item.tweetId)).toEqual(["3", "2", "1"]);
    expect(merged.nextCursor).toEqual(loadedNextCursor);
  });
});
