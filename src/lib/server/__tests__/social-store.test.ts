import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InMemoryResetRepository } from "../reset-repository";
import { SocialStore } from "../social-store";
import { runSync } from "../sync-service";
import { upstreamHttpError } from "../sync-diagnostics";

const minute = 60_000;
const start = Date.parse("2026-12-27T12:00:00Z");
const now = () => new Date(start);
const tweet = {
  tweetId: "101", tweetText: "Test", createdAt: now().toISOString(),
  tweetUrl: "https://x.com/_mohansolo/status/101",
};

describe("SocialData guard and accounting", () => {
  beforeEach(() => {
    vi.stubEnv("SOCIALDATA_API_KEY", "");
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("shares a lease and limits attempts across an hour including failures", async () => {
    const store = new SocialStore();
    await store.reserve("cron", start);
    expect((await store.reserve("admin", start)).skipped).toMatch(/running/);
    await store.finish("cron", [], true, 500);
    expect((await store.reserve("fast", start + 5 * minute)).skipped).toBeTruthy();
    for (const m of [19, 38]) {
      expect((await store.reserve(String(m), start + m * minute)).skipped).toBeUndefined();
      await store.stage(String(m), [], "100", 0, 0);
      await store.finish(String(m), [], false);
    }
    expect((await store.reserve("fourth", start + 59 * minute)).skipped).toBeTruthy();
    expect(await store.usage(now())).toMatchObject({ requests: 3, failed: 1, empty: 2 });
    expect((await store.reserve("next", start + 60 * minute)).skipped).toBeUndefined();
  });

  it("pauses on insufficient credit and ignores a stale lease holder", async () => {
    const store = new SocialStore();
    await store.reserve("expired", start);
    await store.reserve("current", start + 20 * minute);
    await expect(store.stage("expired", [tweet], "101", 1, 0)).rejects.toThrow();
    await store.finish("current", [], true, 402);
    expect((await store.reserve("early", start + 40 * minute)).skipped).toBeTruthy();
    expect((await store.reserve("later", start + 80 * minute)).skipped).toBeUndefined();
  });

  it("replays pending classification without searching or pretending a new check happened", async () => {
    const repository = new InMemoryResetRepository({ syncStatus: { lastSeenTweetId: "100" } });
    const fetchNewTweets = vi.fn(async () => [tweet]);
    const options = { repository, trigger: "cron" as const, xProvider: { fetchNewTweets }, now };
    const first = await runSync({ ...options, classifier: {
      classify: async () => { throw new Error("offline"); },
    } });
    expect(first.log.errorStage).toBe("gemini");
    const retry = await runSync({ ...options, now: () => new Date(start + minute), classifier: {
      classify: async () => ({ isReset: false, confidence: 1, summary: "Test" }),
    } });
    expect(retry.log.status).toBe("ok");
    expect(fetchNewTweets).toHaveBeenCalledTimes(1);
    expect(await repository.getSyncStatus()).toMatchObject({
      lastSeenTweetId: "101", lastSucceededAt: now().toISOString(),
    });
    expect(await repository.social.usage(now())).toMatchObject({ pending: 0, tweets: 1 });
    const next = await runSync(options);
    expect(next.skipped).toBeTruthy();
    expect(fetchNewTweets).toHaveBeenCalledTimes(1);
  });

  it("distinguishes a failed search from a successful empty result", async () => {
    const repository = new InMemoryResetRepository({ syncStatus: { lastSeenTweetId: "100" } });
    await runSync({ repository, now, trigger: "cron", xProvider: {
      fetchNewTweets: async () => { throw upstreamHttpError("SocialData", 500); },
    } });
    expect(await repository.social.usage(now())).toMatchObject({ requests: 1, empty: 0, failed: 1 });
  });

  it("avoids unbounded bootstrap searches and never fetches for an empty dry-run", async () => {
    const repository = new InMemoryResetRepository();
    const fetchNewTweets = vi.fn(async () => []);
    const options = { repository, now, xProvider: { fetchNewTweets } };
    expect((await runSync({ ...options, trigger: "cron" })).log.status).toBe("error");
    expect((await runSync({ ...options, trigger: "admin_dry_run", dryRun: true })).skipped).toBeTruthy();
    expect(fetchNewTweets).not.toHaveBeenCalled();
    expect((await repository.social.usage(now())).requests).toBe(0);
  });

  it("reports raw counts, UTC rollover and real zero vs unavailable balance", async () => {
    vi.stubEnv("SOCIALDATA_API_KEY", "test");
    const request = vi.fn().mockResolvedValueOnce(Response.json({ balance_usd: 0 }))
      .mockRejectedValue(new Error("offline"));
    vi.stubGlobal("fetch", request);
    const store = new SocialStore();
    await store.reserve("one", start);
    await store.stage("one", [tweet], "101", 4, 2);
    expect(await store.usage(now())).toMatchObject({ balance: 0, tweets: 4, duplicates: 2, empty: 0 });
    expect(await store.usage(new Date("2026-12-28"))).toMatchObject({ balance: null, tweets: 0, monthTweets: 4 });
    expect((await store.usage(new Date("2027-01-01"))).monthTweets).toBe(0);
    expect(request.mock.calls[0][0]).toBe("https://api.socialdata.tools/user/balance");
  });
});
