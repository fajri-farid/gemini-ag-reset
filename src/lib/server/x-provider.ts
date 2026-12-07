import "server-only";
import { buildCanonicalTweetUrl } from "@/lib/tweet-url";
import { SyncProviderError, upstreamHttpError } from "./sync-diagnostics";

export interface FetchedTweet {
  tweetId: string;
  tweetText: string;
  createdAt: string;
  tweetUrl: string;
}

export interface XDataProvider {
  fetchNewTweets(
    username: string,
    sinceId?: string | null,
  ): Promise<FetchedTweet[]>;
}

interface SocialDataRawTweet {
  id_str?: unknown;
  id?: unknown;
  full_text?: unknown;
  text?: unknown;
  tweet_created_at?: unknown;
  retweeted_status?: unknown;
  in_reply_to_status_id_str?: unknown;
}

interface SocialDataSearchResponse {
  tweets?: unknown;
}

const NUMERIC_ID_REGEX = /^\d+$/;
const SOCIALDATA_TIMEOUT_MS = 15_000;
const SOCIALDATA_RETRY_DELAY_MS = 2_500;
const SOCIALDATA_RETRY_ELAPSED_LIMIT_MS = 11_000;

function delay(ms: number): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function isRetryableSocialDataError(error: unknown): boolean {
  if (!(error instanceof SyncProviderError)) {
    return false;
  }
  if (error.code === "network_error") {
    return true;
  }
  return (
    error.upstreamHttpStatus !== undefined &&
    error.upstreamHttpStatus >= 500
  );
}

export class SocialDataXProvider implements XDataProvider {
  private readonly apiKey: string;
  private readonly fetchImpl: typeof fetch;
  private readonly retryDelayMs: number;
  private readonly now: () => number;

  constructor(options?: {
    apiKey?: string;
    fetchImpl?: typeof fetch;
    retryDelayMs?: number;
    now?: () => number;
  }) {
    this.apiKey = (
      options?.apiKey ??
      process.env.SOCIALDATA_API_KEY ??
      ""
    ).trim();
    this.fetchImpl = options?.fetchImpl ?? fetch;
    this.retryDelayMs = Math.max(0, options?.retryDelayMs ?? SOCIALDATA_RETRY_DELAY_MS);
    this.now = options?.now ?? (() => Date.now());
  }

  private async requestSearchResponse(url: string): Promise<{
    response: Response;
    signal: AbortSignal;
  }> {
    const signal = AbortSignal.timeout(SOCIALDATA_TIMEOUT_MS);
    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          Accept: "application/json",
        },
        cache: "no-store",
        signal,
      });
    } catch {
      if (signal.aborted) {
        throw new SyncProviderError("timeout", "SocialData request timed out.");
      }
      throw new SyncProviderError("network_error", "Could not connect to SocialData.");
    }

    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      throw upstreamHttpError("SocialData", response.status);
    }

    return { response, signal };
  }

  async fetchNewTweets(
    username: string,
    sinceId?: string | null,
  ): Promise<FetchedTweet[]> {
    if (!this.apiKey) {
      throw new SyncProviderError("missing_config", "SOCIALDATA_API_KEY is not configured.");
    }

    const cleanUsername = username.replace(/^@/, "").trim();
    if (!cleanUsername) {
      throw new SyncProviderError("missing_config", "Target X username is empty.");
    }

    const cleanSinceId = sinceId?.trim() ?? "";
    const hasValidSinceId = NUMERIC_ID_REGEX.test(cleanSinceId);
    const queryParts = [`from:${cleanUsername}`, "-filter:retweets", "-filter:replies"];
    if (hasValidSinceId) {
      queryParts.push(`since_id:${cleanSinceId}`);
    }

    const searchParams = new URLSearchParams({
      query: queryParts.join(" "),
      type: "Latest",
    });

    const searchUrl = `https://api.socialdata.tools/twitter/search?${searchParams.toString()}`;
    const firstAttemptStartedAt = this.now();
    let response: Response;
    let signal: AbortSignal;

    try {
      ({ response, signal } = await this.requestSearchResponse(searchUrl));
    } catch (error) {
      const elapsedMs = Math.max(0, this.now() - firstAttemptStartedAt);
      if (
        !isRetryableSocialDataError(error) ||
        elapsedMs >= SOCIALDATA_RETRY_ELAPSED_LIMIT_MS
      ) {
        throw error;
      }

      await delay(this.retryDelayMs);
      ({ response, signal } = await this.requestSearchResponse(searchUrl));
    }

    let payload: SocialDataSearchResponse | null;
    try {
      payload = (await response.json()) as SocialDataSearchResponse | null;
    } catch (error) {
      if (signal.aborted) {
        throw new SyncProviderError("timeout", "SocialData response timed out.", response.status);
      }
      if (error instanceof SyntaxError) {
        throw new SyncProviderError("invalid_response", "SocialData returned invalid JSON.", response.status);
      }
      throw new SyncProviderError("network_error", "Could not read the SocialData response.", response.status);
    }

    if (!Array.isArray(payload?.tweets)) {
      throw new SyncProviderError(
        "invalid_response",
        "SocialData response is missing a tweets array.",
        response.status,
      );
    }
    const rawTweets = payload.tweets as SocialDataRawTweet[];

    const sinceIdBigInt = hasValidSinceId ? BigInt(cleanSinceId) : null;
    const parsed: FetchedTweet[] = [];

    for (const item of rawTweets) {
      if (!item || typeof item !== "object") {
        continue;
      }

      // Double-guard terhadap retweet dan reply yang tidak relevan.
      if (
        item.retweeted_status !== undefined &&
        item.retweeted_status !== null
      ) {
        continue;
      }
      if (
        typeof item.in_reply_to_status_id_str === "string" &&
        item.in_reply_to_status_id_str.trim().length > 0
      ) {
        continue;
      }

      const rawId =
        typeof item.id_str === "string"
          ? item.id_str.trim()
          : typeof item.id === "number" || typeof item.id === "bigint"
            ? String(item.id)
            : "";

      if (!NUMERIC_ID_REGEX.test(rawId)) {
        continue;
      }

      if (sinceIdBigInt !== null && BigInt(rawId) <= sinceIdBigInt) {
        continue;
      }

      const rawText =
        typeof item.full_text === "string"
          ? item.full_text
          : typeof item.text === "string"
            ? item.text
            : "";
      const tweetText = rawText.trim();
      if (!tweetText) {
        continue;
      }

      const rawCreatedAt =
        typeof item.tweet_created_at === "string"
          ? item.tweet_created_at.trim()
          : "";
      const createdDate = new Date(rawCreatedAt);
      if (!rawCreatedAt || Number.isNaN(createdDate.getTime())) {
        continue;
      }

      parsed.push({
        tweetId: rawId,
        tweetText,
        createdAt: createdDate.toISOString(),
        tweetUrl: buildCanonicalTweetUrl(rawId, cleanUsername),
      });
    }

    return parsed.sort((a, b) => {
      const idA = BigInt(a.tweetId);
      const idB = BigInt(b.tweetId);
      if (idA < idB) return -1;
      if (idA > idB) return 1;
      return 0;
    });
  }
}

export function createDefaultXDataProvider(): XDataProvider {
  return new SocialDataXProvider();
}
