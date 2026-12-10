import { describe, expect, it } from "vitest";
import { buildRecentDaysStrip } from "./pocket";
import type { ResetEvidence } from "./types";

function makeReset(
  tweetId: string,
  resetAt: string,
  kind?: ResetEvidence["kind"],
): ResetEvidence {
  return {
    tweetId,
    resetAt,
    tweetText: `Reset ${tweetId}`,
    tweetUrl: `https://x.com/_mohansolo/status/${tweetId}`,
    ...(kind ? { kind } : {}),
  };
}

describe("buildRecentDaysStrip", () => {
  it("returns 7 consecutive days ending today in the requested timezone", () => {
    const now = new Date("2026-04-12T18:00:00.000Z");
    const cells = buildRecentDaysStrip({
      resets: [
        makeReset("1", "2026-04-12T10:00:00.000Z", "regular"),
        makeReset("2", "2026-04-09T15:00:00.000Z", "banked"),
      ],
      trackingStartedAt: "2026-04-01T00:00:00.000Z",
      timeZone: "UTC",
      locale: "en",
      now,
    });

    expect(cells).toHaveLength(7);
    expect(cells[0]?.dateKey).toBe("2026-04-06");
    expect(cells[6]?.dateKey).toBe("2026-04-12");
    expect(cells[6]?.isToday).toBe(true);
    expect(cells[6]?.hasReset).toBe(true);
    expect(cells[6]?.visualKind).toBe("regular");
    expect(cells[3]?.dateKey).toBe("2026-04-09");
    expect(cells[3]?.visualKind).toBe("banked");
    expect(cells[0]?.hasReset).toBe(false);
    expect(cells[0]?.visualKind).toBe("none");
  });

  it("groups resets according to active timezone boundaries", () => {
    // 2026-04-12T03:00:00Z is Apr 11 in America/Los_Angeles (UTC-7) and Apr 12 in UTC
    const now = new Date("2026-04-12T18:00:00.000Z");
    const reset = makeReset("tz-1", "2026-04-12T03:00:00.000Z");

    const ptCells = buildRecentDaysStrip({
      resets: [reset],
      trackingStartedAt: "2026-04-01T00:00:00.000Z",
      timeZone: "America/Los_Angeles",
      now,
    });

    const apr11 = ptCells.find((cell) => cell.dateKey === "2026-04-11");
    const apr12 = ptCells.find((cell) => cell.dateKey === "2026-04-12");
    expect(apr11?.hasReset).toBe(true);
    expect(apr12?.hasReset).toBe(false);
  });

  it("marks days before trackingStartedAt when no earlier reset exists", () => {
    const now = new Date("2026-04-12T12:00:00.000Z");
    const cells = buildRecentDaysStrip({
      resets: [],
      trackingStartedAt: "2026-04-10T00:00:00.000Z",
      timeZone: "UTC",
      now,
    });

    expect(cells.filter((cell) => cell.isBeforeTracking)).toHaveLength(4);
    expect(cells[4]?.dateKey).toBe("2026-04-10");
    expect(cells[4]?.isBeforeTracking).toBe(false);
  });

  it("supports 14 consecutive days for the 2-week mobile pocket grid", () => {
    const now = new Date("2026-04-12T12:00:00.000Z");
    const cells = buildRecentDaysStrip({
      resets: [
        makeReset("1", "2026-04-12T06:00:00.000Z"),
        makeReset("2", "2026-04-02T06:00:00.000Z"),
      ],
      trackingStartedAt: "2026-03-01T00:00:00.000Z",
      timeZone: "UTC",
      now,
      days: 14,
    });

    expect(cells).toHaveLength(14);
    expect(cells[0]?.dateKey).toBe("2026-03-30");
    expect(cells[13]?.dateKey).toBe("2026-04-12");
    expect(cells[13]?.isToday).toBe(true);
    expect(cells.filter((cell) => cell.hasReset)).toHaveLength(2);
  });
});
