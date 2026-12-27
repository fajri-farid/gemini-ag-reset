import "server-only";
import { siteConfig } from "@/config/site";
import type { SyncIssue, SyncOperation } from "@/lib/sync-diagnostics";
import {
  normalizeClassifierResetKind,
  normalizeResetKind,
  normalizeResetPlans,
} from "@/lib/reset-meta";
import type {
  EvaluatedTweetLog,
  ResetRecord,
  SyncLog,
  SyncTrigger,
} from "@/lib/types";
import {
  SyncProviderError,
  createSyncRunId,
  describeSyncError,
  logSyncStage,
  reportSyncIssue,
} from "./sync-diagnostics";
import {
  RESET_CONFIDENCE_THRESHOLD,
  createDefaultResetClassifier,
  type ResetClassifier,
} from "./reset-classifier";
import { getResetRepository, type ResetRepository } from "./reset-repository";
import {
  createDefaultXDataProvider,
  type FetchedTweet,
  type XDataProvider,
} from "./x-provider";

export interface RunSyncOptions {
  trigger: SyncTrigger;
  runId?: string;
  dryRun?: boolean;
  notifyNewResets?: boolean;
  repository?: ResetRepository;
  xProvider?: XDataProvider;
  classifier?: ResetClassifier;
  onRevalidate?: (resetsChanged: boolean) => void;
  now?: () => Date;
}

export interface RunSyncResult {
  paused?: boolean;
  skipped?: string;
  log: SyncLog;
  savedResets: ResetRecord[];
  dryRun: boolean;
}

function toTextPreview(text: string, maxLength = 180): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) {
    return normalized;
  }
  return `${normalized.slice(0, maxLength - 3)}...`;
}

function getHighestTweetId(
  tweets: readonly FetchedTweet[],
  currentHighest: string | null,
): string | null {
  let highest = currentHighest;
  for (const tweet of tweets) {
    if (!/^\d+$/.test(tweet.tweetId)) {
      continue;
    }
    if (!highest || !/^\d+$/.test(highest)) {
      highest = tweet.tweetId;
      continue;
    }
    if (BigInt(tweet.tweetId) > BigInt(highest)) {
      highest = tweet.tweetId;
    }
  }
  return highest;
}

export async function runSync(options: RunSyncOptions): Promise<RunSyncResult> {
  const dryRun = Boolean(options.dryRun);
  const now = options.now ?? (() => new Date());
  const startedAt = now();
  const ranAt = startedAt.toISOString();
  const context = {
    runId: options.runId ?? createSyncRunId(ranAt),
    trigger: options.trigger,
  };
  const elapsed = (started: number) => Math.max(0, now().getTime() - started);

  let repo: ResetRepository | undefined;
  let statusLoaded = false;
  let reserved = false;
  const completed: string[] = [];
  let publicStatusChanged = false;
  let fetchedCount = 0;
  let skippedCount = 0;
  const evaluatedTweets: EvaluatedTweetLog[] = [];
  const savedResets: ResetRecord[] = [];
  const warnings: SyncIssue[] = [];
  let failure: SyncIssue | undefined;
  let operation: SyncOperation = "configure_firestore";
  let operationStartedAt = startedAt.getTime();

  function beginOperation(next: SyncOperation) {
    operation = next;
    operationStartedAt = now().getTime();
    logSyncStage(context, next);
  }

  function reportWarning(at: SyncOperation, error: unknown) {
    const warning = describeSyncError(at, error);
    warnings.push(warning);
    reportSyncIssue(context, warning, { warning: true });
  }

  function buildLog(): SyncLog {
    return {
      id: context.runId,
      ranAt,
      trigger: context.trigger,
      status: failure ? "error" : "ok",
      fetchedCount,
      savedCount: savedResets.length,
      skippedCount,
      durationMs: elapsed(startedAt.getTime()),
      errorStage: failure?.stage ?? "none",
      errorMessage: failure?.message ?? null,
      evaluatedTweets,
      ...(failure && { failure }),
      ...(warnings.length > 0 && { warnings: [...warnings] }),
    };
  }

  try {
    repo = options.repository ?? getResetRepository();
    beginOperation("read_sync_status");
    const status = await repo.getSyncStatus();
    statusLoaded = true;

    let fetchedTweets: FetchedTweet[];
    let cursor = status.lastSeenTweetId;
    let replayedAt: number | undefined;
    if (dryRun) {
      fetchedTweets = await repo.social.sample();
      if (!fetchedTweets.length) {
        return { log: buildLog(), savedResets, dryRun, skipped: "No cached tweets yet. Wait for a live check with new posts." };
      }
    } else {
      const sinceTime = Date.parse(status.lastSucceededAt ?? "");
      if (!cursor?.match(/^[1-9]\d*$/)) cursor = null;
      const lease = await repo.social.reserve(
        context.runId, now().getTime(), Boolean(cursor) || Number.isFinite(sinceTime),
      );
      if (lease.skipped) {
        return { log: buildLog(), savedResets, dryRun, skipped: lease.skipped, paused: lease.paused };
      }
      if (lease.uninitialized) {
        beginOperation("search_tweets");
        throw new SyncProviderError("missing_config", "Missing tweet cursor and last successful check.");
      }
      reserved = true;
      cursor = lease.cursor ?? cursor;
      if (lease.replay) {
        fetchedTweets = lease.replay;
        replayedAt = lease.checkedAt;
      } else {
        beginOperation("search_tweets");
        const provider = options.xProvider ?? createDefaultXDataProvider();
        let rawCount: number | undefined;
        let duplicates = 0;
        const tweets = await provider.fetchNewTweets(
          siteConfig.targetAccount.username, cursor, {
            sinceTime: cursor ? undefined : Math.floor(sinceTime / 1000) - 60,
            onResponse(raw, repeated) { rawCount = raw; duplicates = repeated; },
          },
        );
        cursor = getHighestTweetId(tweets, cursor);
        beginOperation("update_sync_status");
        fetchedTweets = await repo.social.stage(
          context.runId, tweets, cursor, rawCount ?? tweets.length, duplicates,
        );
      }
    }
    fetchedCount = fetchedTweets.length;

    let classifier = options.classifier;
    for (const tweet of fetchedTweets) {
      beginOperation("classify_tweet");
      classifier ??= createDefaultResetClassifier();
      const remaining = 24_000 - elapsed(startedAt.getTime());
      if (remaining < 1000) throw new SyncProviderError("timeout", "Classification deferred.");
      const classification = await classifier.classify(tweet.tweetText, remaining);
      const classifiedKind = normalizeClassifierResetKind(
        classification.kind,
        classification.isReset,
      );
      const classifiedIsReset = classification.isReset && classifiedKind !== "none";
      const classifiedPlans = classifiedIsReset
        ? normalizeResetPlans(classification.plans)
        : [];
      const qualifies = classifiedIsReset &&
        classification.confidence >= RESET_CONFIDENCE_THRESHOLD;

      if (qualifies && !dryRun) {
        beginOperation("save_reset");
        const saved = await repo.upsertReset({
          ...(options.notifyNewResets ? { notify: "new" as const } : {}),
          tweetId: tweet.tweetId,
          tweetUrl: tweet.tweetUrl,
          tweetText: tweet.tweetText,
          summary: classification.summary,
          confidence: classification.confidence,
          source: "auto",
          resetAt: tweet.createdAt,
          kind: normalizeResetKind(classifiedKind),
          plans: classifiedPlans,
        });
        savedResets.push(saved);
      } else if (!qualifies) {
        skippedCount += 1;
      }

      completed.push(tweet.tweetId);
      evaluatedTweets.push({
        tweetId: tweet.tweetId,
        textPreview: toTextPreview(tweet.tweetText),
        isReset: classifiedIsReset,
        kind: classifiedKind,
        plans: classifiedPlans,
        confidence: classification.confidence,
        summary: classification.summary,
        saved: qualifies && !dryRun,
      });
    }

    if (!dryRun) {
      beginOperation("update_sync_status");
      const checkedAt = (replayedAt === undefined ? now() : new Date(replayedAt)).toISOString();
      await repo.updateSyncStatus({
        lastCheckedAt: checkedAt,
        lastSucceededAt: checkedAt,
        lastSeenTweetId: cursor,
        lastStatus: "ok",
        lastErrorMessage: null,
      });
      publicStatusChanged = true;
    }
  } catch (error) {
    failure = describeSyncError(operation, error, elapsed(operationStartedAt));
    reportSyncIssue(context, failure);
  }

  if (repo && statusLoaded && !dryRun && failure && failure.operation !== "update_sync_status") {
    try {
      beginOperation("update_sync_status");
      await repo.updateSyncStatus({
        lastCheckedAt: now().toISOString(),
        lastStatus: "error",
        lastErrorMessage: failure.message,
      });
    } catch (error) {
      reportWarning("update_sync_status", error);
    }
  }

  if (repo && reserved) {
    try {
      await repo.social.finish(context.runId, completed,
        failure?.operation === "search_tweets", failure?.upstreamHttpStatus);
    } catch (error) {
      if (failure) reportWarning("update_sync_status", error);
      else {
        failure = describeSyncError("update_sync_status", error);
        reportSyncIssue(context, failure);
      }
    }
  }

  if (!dryRun && (publicStatusChanged || savedResets.length > 0)) {
    try {
      options.onRevalidate?.(savedResets.length > 0);
    } catch (error) {
      reportWarning("revalidate_cache", error);
    }
  }

  let log = buildLog();
  if (repo) {
    beginOperation("write_sync_log");
    try {
      log = await repo.appendSyncLog(log);
    } catch (error) {
      if (failure) {
        reportWarning("write_sync_log", error);
      } else {
        failure = describeSyncError("write_sync_log", error, elapsed(operationStartedAt));
        reportSyncIssue(context, failure);
      }
      log = buildLog();
    }
  }

  return { log, savedResets, dryRun };
}
