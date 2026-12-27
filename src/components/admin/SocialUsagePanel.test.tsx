import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SocialUsagePanel } from "./SocialUsagePanel";

describe("SocialData admin usage", () => {
  const usage = {
    requests: 3, empty: 1, failed: 1, tweets: 3, duplicates: 0,
    pending: 1, monthTweets: 90, balance: 0.1,
  };

  it("shows the balance separately from tweet estimates", () => {
    const html = renderToStaticMarkup(<SocialUsagePanel usage={usage} />);
    for (const amount of ["$0.1000", "$0.0006", "$0.0180", "166"]) {
      expect(html).toContain(amount);
    }
    expect(html).not.toContain('role="status"');
  });

  it("warns about low credit and high usage without mistaking missing data for zero", () => {
    const html = renderToStaticMarkup(<SocialUsagePanel usage={{ ...usage, tweets: 50, balance: 0.02 }} />);
    expect(html).toContain("Balance at or below");
    expect(html).toContain("50 tweets");
    const offline = renderToStaticMarkup(<SocialUsagePanel usage={{ ...usage, balance: null }} />);
    expect(offline).toContain("Unavailable");
    expect(offline).not.toContain("Balance at or below");
  });
});
