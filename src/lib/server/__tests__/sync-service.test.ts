import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ResetClassifier } from "../reset-classifier";
import { InMemoryResetRepository } from "../reset-repository";
import { upstreamHttpError } from "../sync-diagnostics";
import { runSync } from "../sync-service";
import type { FetchedTweet, XDataProvider } from "../x-provider";

function makeTweet(
  tweetId: string,
  tweetText: string,
  createdAt: string,
): FetchedTweet {
  return {
    tweetId,
    tweetText,
    createdAt,
    tweetUrl: `https://x.com/_mohansolo/status/${tweetId}`,
  };
}

describe("runSync", () => {
  beforeEach(() => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => { vi.restoreAllMocks(); });

  it("updates lastCheckedAt, revalidates, and logs ok with no new tweets", async () => {
    const repo = new InMemoryResetRepository({ syncStatus: { lastSeenTweetId: "1" } });
    const archiveInvalidations: boolean[] = [];

    const result = await runSync({
      trigger: "cron",
      repository: repo,
      xProvider: { async fetchNewTweets() { return []; } },
      classifier: {
        async classify() {
          throw new Error("Should not classify");
        },
      },
      onRevalidate: (resetsChanged) => {
        archiveInvalidations.push(resetsChanged);
      },
      now: () => new Date("2026-11-26T12:00:00.000Z"),
    });

    expect(result.log.status).toBe("ok");
    expect(result.log.savedCount).toBe(0);
    expect(result.log.failure).toBeUndefined();
    expect(result.savedResets).toHaveLength(0);
    expect(archiveInvalidations).toEqual([false]);

    const status = await repo.getSyncStatus();
    expect(status.lastCheckedAt).toBe("2026-11-26T12:00:00.000Z");
    expect(status.lastSucceededAt).toBe("2026-11-26T12:00:00.000Z");
    expect(status.lastStatus).toBe("ok");
  });

  it("saves qualifying tweets (>= 0.85), skips low-confidence/non-reset tweets, and advances lastSeenTweetId", async () => {
    const repo = new InMemoryResetRepository({ syncStatus: { lastSeenTweetId: "1" } });
    const archiveInvalidations: boolean[] = [];

    const tweets = [
      makeTweet(
        "1860000000000000300",
        "Enjoy the weekend everyone!",
        "2026-11-25T12:00:00.000Z",
      ),
      makeTweet(
        "1860000000000000301",
        "Maybe quota reset soon?",
        "2026-11-25T16:00:00.000Z",
      ),
      makeTweet(
        "1860000000000000302",
        "Resetting Gemini quota for all Antigravity users!",
        "2026-11-26T10:00:00.000Z",
      ),
    ];

    const xProvider: XDataProvider = {
      async fetchNewTweets() {
        return tweets;
      },
    };
    const classifier: ResetClassifier = {
      async classify(text) {
        if (text.includes("Resetting Gemini quota")) {
          return {
            isReset: true,
            confidence: 0.92,
            summary: "Gemini quota reset for all Antigravity users.",
          };
        }
        if (text.includes("soon")) {
          return {
            isReset: true,
            confidence: 0.72,
            summary: "Uncertain teaser.",
          };
        }
        return {
          isReset: false,
          confidence: 0.1,
          summary: null,
        };
      },
    };

    const result = await runSync({
      trigger: "cron",
      repository: repo,
      xProvider,
      classifier,
      onRevalidate: (resetsChanged) => {
        archiveInvalidations.push(resetsChanged);
      },
      now: () => new Date("2026-11-26T12:00:00.000Z"),
    });

    expect(result.log.status).toBe("ok");
    expect(result.log.fetchedCount).toBe(3);
    expect(result.log.savedCount).toBe(1);
    expect(result.log.skippedCount).toBe(2);
    expect(result.savedResets.map((r) => r.tweetId)).toEqual([
      "1860000000000000302",
    ]);
    expect(archiveInvalidations).toEqual([true]);

    const saved = await repo.listResets();
    expect(saved).toHaveLength(1);
    expect((await repo.getSyncStatus()).lastSeenTweetId).toBe(
      "1860000000000000302",
    );
  });

  it("records x_fetch error without overwriting existing resets, lastSucceededAt, or revalidating public cache", async () => {
    const repo = new InMemoryResetRepository({
      syncStatus: {
        lastCheckedAt: "2026-11-26T11:55:00.000Z",
        lastSucceededAt: "2026-11-26T11:55:00.000Z",
        lastStatus: "ok",
      },
      resets: [
        {
          tweetId: "1860000000000000100",
          tweetUrl: "https://x.com/_mohansolo/status/1860000000000000100",
          tweetText: "Existing reset",
          summary: "Existing",
          confidence: 0.99,
          source: "auto",
          resetAt: "2026-11-20T12:00:00.000Z",
          createdAt: "2026-11-20T12:00:00.000Z",
          updatedAt: "2026-11-20T12:00:00.000Z",
        },
      ],
    });
    const onRevalidate = vi.fn();

    const result = await runSync({
      trigger: "cron",
      repository: repo,
      xProvider: {
        async fetchNewTweets() {
          throw upstreamHttpError("SocialData", 500);
        },
      },
      classifier: {
        async classify() {
          return { isReset: false, confidence: 0, summary: null };
        },
      },
      onRevalidate,
      now: () => new Date("2026-11-26T12:00:00.000Z"),
    });

    expect(result.log.status).toBe("error");
    expect(result.log.errorStage).toBe("x_fetch");
    expect(result.log.failure).toMatchObject({
      source: "SocialData",
      operation: "search_tweets",
      code: "upstream_error",
      upstreamHttpStatus: 500,
    });
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining(result.log.id));
    expect(await repo.listSyncLogs()).toEqual([result.log]);
    expect(await repo.getSyncStatus()).toMatchObject({
      lastStatus: "error",
      lastCheckedAt: "2026-11-26T12:00:00.000Z",
      lastSucceededAt: "2026-11-26T11:55:00.000Z",
    });
    expect(onRevalidate).not.toHaveBeenCalled();
    expect(await repo.listResets()).toHaveLength(1);
  });

  it("reports the provider failure before attempting Firestore recovery and preserves it if recovery fails", async () => {
    const repo = new InMemoryResetRepository({ syncStatus: { lastSeenTweetId: "1001" } });
    const runId = "test-cron-run";
    vi.spyOn(repo, "updateSyncStatus").mockImplementationOnce(async () => {
      expect(console.error).toHaveBeenCalledWith(expect.stringContaining('"upstreamHttpStatus":500'));
      throw Object.assign(new Error("internal-database-detail"), { code: 14 });
    });
    vi.spyOn(repo, "appendSyncLog").mockRejectedValueOnce(new Error("internal-log-detail"));

    const result = await runSync({
      trigger: "cron",
      runId,
      repository: repo,
      xProvider: {
        async fetchNewTweets() { throw upstreamHttpError("SocialData", 500); },
      },
    });

    expect(result.log).toMatchObject({
      id: runId,
      status: "error",
      errorStage: "x_fetch",
      failure: { upstreamHttpStatus: 500 },
      warnings: [
        { operation: "update_sync_status", code: "unavailable" },
        { operation: "write_sync_log", code: "operation_failed" },
      ],
    });
    expect(vi.mocked(console.error).mock.calls[0][0]).toContain(runId);
    expect(console.warn).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(result)).not.toContain("internal-");
    expect((await repo.getSyncStatus()).lastSeenTweetId).toBe("1001");
  });

  it("identifies a failed Firestore status read before any provider request", async () => {
    const repo = new InMemoryResetRepository({ syncStatus: { lastSeenTweetId: "1" } });
    const provider = { fetchNewTweets: vi.fn<XDataProvider["fetchNewTweets"]>() };
    vi.spyOn(repo, "getSyncStatus").mockRejectedValueOnce({ code: 7 });

    const result = await runSync({ trigger: "cron", repository: repo, xProvider: provider });

    expect(provider.fetchNewTweets).not.toHaveBeenCalled();
    expect(result.log.failure).toMatchObject({
      source: "Firestore",
      operation: "read_sync_status",
      code: "forbidden",
    });
    expect(await repo.listSyncLogs()).toEqual([result.log]);
  });

  it("reports a failed log write even when the reset check succeeded", async () => {
    const repo = new InMemoryResetRepository({ syncStatus: { lastSeenTweetId: "1" } });
    vi.spyOn(repo, "appendSyncLog").mockRejectedValueOnce(new Error("log failed"));

    const result = await runSync({
      trigger: "cron",
      repository: repo,
      xProvider: { fetchNewTweets: async () => [] },
    });

    expect(result.log.status).toBe("error");
    expect(result.log.failure).toMatchObject({ operation: "write_sync_log", source: "Firestore" });
    expect((await repo.getSyncStatus()).lastStatus).toBe("ok");
  });

  it("records gemini error without overwriting existing resets", async () => {
    const repo = new InMemoryResetRepository({
      syncStatus: { lastSeenTweetId: "1860000000000000100" },
      resets: [
        {
          tweetId: "1860000000000000100",
          tweetUrl: "https://x.com/_mohansolo/status/1860000000000000100",
          tweetText: "Existing reset",
          summary: "Existing",
          confidence: 0.99,
          source: "auto",
          resetAt: "2026-11-20T12:00:00.000Z",
          createdAt: "2026-11-20T12:00:00.000Z",
          updatedAt: "2026-11-20T12:00:00.000Z",
        },
      ],
    });

    const result = await runSync({
      trigger: "admin_live",
      repository: repo,
      xProvider: {
        async fetchNewTweets() {
          return [
            makeTweet(
              "1860000000000000200",
              "Quota reset is live",
              "2026-11-26T10:00:00.000Z",
            ),
          ];
        },
      },
      classifier: {
        async classify() {
          throw new Error("Gemini quota exceeded");
        },
      },
    });

    expect(result.log.status).toBe("error");
    expect(result.log.errorStage).toBe("gemini");
    expect((await repo.getSyncStatus()).lastStatus).toBe("error");
    expect(await repo.listResets()).toHaveLength(1);
  });

  it("evaluates tweets in dryRun mode without modifying resets, sync_status, or triggering revalidation", async () => {
    const repo = new InMemoryResetRepository({
      syncStatus: {
        lastSeenTweetId: "1860000000000000100",
        lastStatus: "ok",
      },
    });
    await repo.social.reserve("seed", Date.now());
    await repo.social.stage("seed", [
      makeTweet("1860000000000000400", "Quota reset is live!", "2026-11-26T11:00:00.000Z"),
    ], "1860000000000000400", 1, 0);
    await repo.social.finish("seed", [], false);
    let revalidated = false;
    const result = await runSync({
      trigger: "admin_dry_run",
      dryRun: true,
      repository: repo,
      xProvider: { fetchNewTweets: async () => { throw new Error("Unexpected search"); } },
      classifier: {
        async classify() {
          return {
            isReset: true,
            confidence: 0.95,
            summary: "Quota reset live.",
          };
        },
      },
      onRevalidate: () => {
        revalidated = true;
      },
    });

    expect(result.dryRun).toBe(true);
    expect(result.log.trigger).toBe("admin_dry_run");
    expect(result.log.status).toBe("ok");
    expect(result.log.evaluatedTweets).toEqual([
      {
        tweetId: "1860000000000000400",
        textPreview: "Quota reset is live!",
        isReset: true,
        kind: "regular",
        plans: [],
        confidence: 0.95,
        summary: "Quota reset live.",
        saved: false,
      },
    ]);
    expect(result.savedResets).toHaveLength(0);
    expect(await repo.listResets()).toHaveLength(0);
    expect((await repo.getSyncStatus()).lastSeenTweetId).toBe(
      "1860000000000000100",
    );
    expect(revalidated).toBe(false);
  });

  it("persists classified banked kind and normalized target plans", async () => {
    const repo = new InMemoryResetRepository({ syncStatus: { lastSeenTweetId: "1" } });
    const result = await runSync({
      trigger: "cron",
      repository: repo,
      xProvider: {
        async fetchNewTweets() {
          return [
            makeTweet(
              "1860000000000000500",
              "Dropped +1 banked reset for Pro & Ultra users!",
              "2026-11-28T10:00:00.000Z",
            ),
          ];
        },
      },
      classifier: {
        async classify() {
          return {
            isReset: true,
            kind: "banked",
            plans: ["Ultra", "pro", "free"],
            confidence: 0.97,
            summary: "Banked quota reset for Pro & Ultra users.",
          };
        },
      },
    });

    expect(result.savedResets).toHaveLength(1);
    expect(result.savedResets[0].kind).toBe("banked");
    expect(result.savedResets[0].plans).toEqual(["pro", "ultra"]);
    expect(result.log.evaluatedTweets[0].kind).toBe("banked");
    expect(result.log.evaluatedTweets[0].plans).toEqual(["pro", "ultra"]);
  });
});
