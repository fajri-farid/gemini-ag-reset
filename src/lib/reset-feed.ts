import { compareResetsDescending, computeFeedIntervals } from "./metrics";
import { normalizeResetKind, normalizeResetPlans } from "./reset-meta";
import type {
  ResetEvidence,
  ResetFeedCursor,
  ResetFeedItem,
  ResetFeedPage,
} from "./types";

export function paginateResetFeed(
  orderedResets: readonly ResetEvidence[],
  count: number,
  after?: ResetFeedCursor,
): ResetFeedPage {
  const start = after
    ? orderedResets.findIndex((reset) => compareResetsDescending(reset, after) > 0)
    : 0;
  if (start === -1) {
    return { items: [], nextCursor: null };
  }

  const batch = orderedResets.slice(start, start + count + 1);
  const items = computeFeedIntervals(batch.map(({ tweetId, tweetUrl, tweetText, resetAt, kind, plans }) => ({
    tweetId,
    tweetUrl,
    tweetText,
    resetAt,
    kind: normalizeResetKind(kind),
    plans: normalizeResetPlans(plans),
  }))).slice(0, count);
  const last = batch[count - 1];
  return {
    items,
    nextCursor:
      batch.length > count
        ? { tweetId: last.tweetId, resetAt: new Date(last.resetAt).toISOString() }
        : null,
  };
}

export function mergeFreshResetFeedPage(
  freshFirstPage: ResetFeedPage,
  extraItems: readonly ResetFeedItem[],
  loadedNextCursor?: ResetFeedCursor | null,
): ResetFeedPage {
  if (extraItems.length === 0) {
    return freshFirstPage;
  }

  const freshIds = new Set(freshFirstPage.items.map((item) => item.tweetId));
  const olderItems = extraItems.filter((item) => !freshIds.has(item.tweetId));

  return {
    items: [...freshFirstPage.items, ...olderItems],
    nextCursor:
      loadedNextCursor === undefined
        ? freshFirstPage.nextCursor
        : loadedNextCursor,
  };
}
