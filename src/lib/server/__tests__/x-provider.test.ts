import { afterEach, describe, expect, it, vi } from "vitest";
import { SocialDataXProvider } from "../x-provider";

describe("SocialDataXProvider", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("builds search query with since_id, filters retweets/replies, and sorts ascending", async () => {
    let capturedUrl = "";
    let capturedAuth = "";

    const mockFetch: typeof fetch = async (input, init) => {
      capturedUrl = String(input);
      const headers = new Headers(init?.headers);
      capturedAuth = headers.get("Authorization") ?? "";

      return new Response(
        JSON.stringify({
          tweets: [
            {
              id_str: "1860000000000000200",
              full_text: "Resetting Gemini quota for all Antigravity users!",
              tweet_created_at: "2026-11-26T10:00:00.000000Z",
            },
            {
              id_str: "1860000000000000150",
              full_text: "Rest will happen shortly!",
              tweet_created_at: "2026-11-25T18:00:00.000000Z",
            },
            {
              id_str: "1860000000000000100",
              full_text: "Already seen tweet",
              tweet_created_at: "2026-11-24T10:00:00.000000Z",
            },
            {
              id_str: "1860000000000000250",
              full_text: "RT @someone: retweeted",
              tweet_created_at: "2026-11-26T11:00:00.000000Z",
              retweeted_status: { id_str: "999" },
            },
            {
              id_str: "1860000000000000260",
              full_text: "@user reply tweet",
              tweet_created_at: "2026-11-26T11:05:00.000000Z",
              in_reply_to_status_id_str: "888",
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    const provider = new SocialDataXProvider({
      apiKey: "socialdata-test-key",
      fetchImpl: mockFetch,
    });

    const tweets = await provider.fetchNewTweets(
      "@_mohansolo",
      "1860000000000000100",
    );

    expect(capturedAuth).toBe("Bearer socialdata-test-key");
    const parsedUrl = new URL(capturedUrl);
    expect(parsedUrl.searchParams.get("query")).toBe(
      "from:_mohansolo -filter:retweets -filter:replies since_id:1860000000000000100",
    );

    expect(tweets.map((t) => t.tweetId)).toEqual([
      "1860000000000000150",
      "1860000000000000200",
    ]);
    expect(tweets[1].tweetUrl).toBe(
      "https://x.com/_mohansolo/status/1860000000000000200",
    );
  });

  it.each([
    [401, "unauthorized"],
    [402, "insufficient_credits"],
    [422, "invalid_request"],
    [429, "rate_limited"],
    [500, "upstream_error"],
  ])("reports upstream HTTP %i with its cause code", async (status, code) => {
    const mockFetch = vi.fn<typeof fetch>(async () =>
      new Response("untrusted-error-body", { status }),
    );

    const provider = new SocialDataXProvider({
      apiKey: "secret-socialdata-key",
      fetchImpl: mockFetch,
      retryDelayMs: 0,
    });

    await expect(provider.fetchNewTweets("_mohansolo")).rejects.toMatchObject({
      code,
      upstreamHttpStatus: status,
      message: `SocialData API responded with HTTP ${status}`,
    });
    expect(mockFetch).toHaveBeenCalledTimes(status >= 500 ? 2 : 1);
  });

  it("retries once after HTTP 500 with a 2.5s delay and succeeds", async () => {
    vi.useFakeTimers();
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("upstream error", { status: 500 }))
      .mockResolvedValueOnce(Response.json({ tweets: [] }));

    const provider = new SocialDataXProvider({
      apiKey: "socialdata-test-key",
      fetchImpl: mockFetch,
    });

    const promise = provider.fetchNewTweets("_mohansolo");
    await vi.advanceTimersByTimeAsync(2_499);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    await expect(promise).resolves.toEqual([]);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("retries once after a fast network error and succeeds", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new Error("transient-network-error"))
      .mockResolvedValueOnce(Response.json({ tweets: [] }));

    const provider = new SocialDataXProvider({
      apiKey: "socialdata-test-key",
      fetchImpl: mockFetch,
      retryDelayMs: 0,
    });

    await expect(provider.fetchNewTweets("_mohansolo")).resolves.toEqual([]);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("skips retry when the first attempt already took >= 11s", async () => {
    const now = vi.fn().mockReturnValueOnce(1_000).mockReturnValueOnce(12_000);
    const mockFetch = vi.fn<typeof fetch>(async () =>
      new Response("upstream error", { status: 500 }),
    );

    const provider = new SocialDataXProvider({
      apiKey: "socialdata-test-key",
      fetchImpl: mockFetch,
      retryDelayMs: 0,
      now,
    });

    await expect(provider.fetchNewTweets("_mohansolo")).rejects.toMatchObject({
      code: "upstream_error",
      upstreamHttpStatus: 500,
    });
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it.each(["not JSON", "{}", '{"tweets":null}'])(
    "reports a malformed response (%s)",
    async (body) => {
      const provider = new SocialDataXProvider({
        apiKey: "socialdata-test-key",
        fetchImpl: async () => new Response(body),
      });

      await expect(provider.fetchNewTweets("_mohansolo")).rejects.toMatchObject({
        code: "invalid_response",
        upstreamHttpStatus: 200,
      });
    },
  );

  it("accepts an empty tweets array", async () => {
    const provider = new SocialDataXProvider({
      apiKey: "socialdata-test-key",
      fetchImpl: async () => Response.json({ tweets: [] }),
    });

    await expect(provider.fetchNewTweets("_mohansolo")).resolves.toEqual([]);
  });

  it("applies a deadline and reports a timeout without retrying", async () => {
    const controller = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
    const mockFetch = vi.fn<typeof fetch>(async (_url, options) => {
      expect(options?.signal).toBe(controller.signal);
      controller.abort(new DOMException("Timed out", "TimeoutError"));
      throw controller.signal.reason;
    });
    const provider = new SocialDataXProvider({
      apiKey: "socialdata-test-key",
      fetchImpl: mockFetch,
      retryDelayMs: 0,
    });

    await expect(provider.fetchNewTweets("_mohansolo")).rejects.toMatchObject({ code: "timeout" });
    expect(timeout).toHaveBeenCalledWith(15_000);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("reports a network failure without forwarding its raw message", async () => {
    const provider = new SocialDataXProvider({
      apiKey: "socialdata-test-key",
      fetchImpl: async () => { throw new Error("untrusted-network-detail"); },
      retryDelayMs: 0,
    });

    await expect(provider.fetchNewTweets("_mohansolo")).rejects.toMatchObject({
      code: "network_error",
      message: "Could not connect to SocialData.",
    });
  });
});
