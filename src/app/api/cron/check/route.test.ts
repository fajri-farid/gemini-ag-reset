import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as firebaseAdmin from "@/lib/server/firebase-admin";
import * as resetRepository from "@/lib/server/reset-repository";
import { formatSyncLogFailure } from "@/lib/sync-diagnostics";
import { POST } from "./route";

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: vi.fn(),
}));

vi.mock("@/lib/server/public-data", () => ({
  revalidatePublicTrackerStatus: vi.fn(),
}));

describe("POST /api/cron/check diagnostics", () => {
  const cronSecret = "cron-test-only";

  beforeEach(() => {
    vi.stubEnv("CRON_SECRET", cronSecret);
    vi.stubEnv("SOCIALDATA_API_KEY", "socialdata-test-only");
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("correlates a SocialData 500 across the HTTP response, history, and runtime log", async () => {
    const repo = new resetRepository.InMemoryResetRepository({ syncStatus: { lastSeenTweetId: "1" } });
    vi.spyOn(firebaseAdmin, "isFirebaseAdminConfigured").mockReturnValue(true);
    vi.spyOn(resetRepository, "getResetRepository").mockReturnValue(repo);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("untrusted-upstream-body", { status: 500 })));

    const response = await POST(new Request("https://example.test/api/cron/check", {
      method: "POST",
      headers: { Authorization: `Bearer ${cronSecret}` },
    }));
    const body = await response.json();

    expect(response.status).toBe(502);
    expect(body).toMatchObject({
      ok: false,
      httpStatus: 502,
      savedCount: 0,
      log: { failure: { source: "SocialData", operation: "search_tweets", upstreamHttpStatus: 500 } },
    });
    expect(body.runId).toBe(body.log.id);
    expect(await repo.listSyncLogs()).toEqual([body.log]);
    expect(formatSyncLogFailure(body.log)).toBe("SocialData · Search tweets · HTTP 500");

    const event = JSON.parse(String(vi.mocked(console.error).mock.calls[0][0]));
    expect(event).toMatchObject({
      event: "sync.failed",
      runId: body.runId,
      trigger: "cron",
      operation: "search_tweets",
      upstreamHttpStatus: 500,
    });
    expect(JSON.stringify([body, event])).not.toContain("untrusted-upstream-body");
  });

  it("returns a request ID for rejected cron authentication", async () => {
    const repoLookup = vi.spyOn(resetRepository, "getResetRepository");
    const response = await POST(new Request("https://example.test/api/cron/check", { method: "POST" }));
    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body).toMatchObject({
      runId: expect.any(String),
      httpStatus: 401,
      failure: { stage: "auth", operation: "authorize_cron", code: "unauthorized" },
    });
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining(body.runId));
    expect(repoLookup).not.toHaveBeenCalled();
  });
});
