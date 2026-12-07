import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { SyncLog } from "@/lib/types";
import { AdminSyncLogsTable } from "./AdminSyncLogsTable";

describe("Admin sync history", () => {
  it("shows the provider failure directly in the results table", () => {
    const log: SyncLog = {
      id: "test-run",
      ranAt: "2026-12-05T02:00:00.000Z",
      trigger: "cron",
      status: "error",
      fetchedCount: 0,
      savedCount: 0,
      skippedCount: 0,
      durationMs: 6201,
      errorStage: "x_fetch",
      errorMessage: "SocialData API responded with HTTP 500",
      evaluatedTweets: [],
      failure: {
        stage: "x_fetch",
        source: "SocialData",
        operation: "search_tweets",
        code: "upstream_error",
        message: "SocialData API responded with HTTP 500",
        upstreamHttpStatus: 500,
      },
    };

    const html = renderToStaticMarkup(<AdminSyncLogsTable logs={[log]} />);

    expect(html).toContain("SocialData · Search tweets · HTTP 500");
    expect(html).toContain("Details</button>");
  });

  it("shows a log read error when history is unavailable", () => {
    const html = renderToStaticMarkup(
      <AdminSyncLogsTable logs={[]} loadError="Read sync logs failed. Run ID test-request" />,
    );

    expect(html).toContain("Read sync logs failed. Run ID test-request");
    expect(html).not.toContain("No sync runs logged yet.");
  });
});
