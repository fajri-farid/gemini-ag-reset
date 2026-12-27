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

    const onResponse = vi.fn();
    const tweets = await provider.fetchNewTweets(
      "@_mohansolo",
      "1860000000000000100", { onResponse },
    );
    expect(onResponse).toHaveBeenCalledWith(5, 1);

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
    });

    await expect(provider.fetchNewTweets("_mohansolo")).rejects.toMatchObject({
      code,
      upstreamHttpStatus: status,
      message: `SocialData API responded with HTTP ${status}`,
    });
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("bounds the search when the cursor is missing", async () => {
    const request = vi.fn<typeof fetch>(async () => Response.json({ tweets: [] }));
    const provider = new SocialDataXProvider({ apiKey: "test", fetchImpl: request });
    await provider.fetchNewTweets("_mohansolo", null, { sinceTime: 123 });
    expect(decodeURIComponent(String(request.mock.calls[0][0]))).toContain("since_time:123");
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
    });

    await expect(provider.fetchNewTweets("_mohansolo")).rejects.toMatchObject({ code: "timeout" });
    expect(timeout).toHaveBeenCalledWith(15_000);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("reports a network failure without forwarding its raw message", async () => {
    const provider = new SocialDataXProvider({
      apiKey: "socialdata-test-key",
      fetchImpl: async () => { throw new Error("untrusted-network-detail"); },
    });

    await expect(provider.fetchNewTweets("_mohansolo")).rejects.toMatchObject({
      code: "network_error",
      message: "Could not connect to SocialData.",
    });
  });
});
