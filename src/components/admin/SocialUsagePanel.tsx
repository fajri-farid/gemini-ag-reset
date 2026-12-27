import type { SocialUsage } from "@/lib/admin-api";

export function SocialUsagePanel({ usage }: { usage: SocialUsage | null }) {
  const money = (amount: number) => `$${amount.toFixed(4)}`;
  const cost = (tweets: number) => money(tweets * 0.0002);
  const balance = usage?.balance ?? null;
  const low = balance !== null && balance <= 0.02;
  const high = usage && usage.tweets >= 50;

  return (
    <section aria-labelledby="social-usage" className="neo-card p-5 sm:p-6">
      <h2 id="social-usage" className="text-lg font-extrabold text-ink">SocialData usage</h2>
      {usage ? (
        <>
          <p className="mt-1 text-sm text-ink-muted">
            Account balance at last refresh. Estimates cover tweets returned to this app since monitoring began. Daily totals use UTC.
          </p>
          <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {[
              ["Balance", balance === null ? "Unavailable" : money(balance)],
              ["Today (est.)", cost(usage.tweets)],
              ["This month (est.)", cost(usage.monthTweets)],
              ["Searches today", usage.requests],
              ["Empty today", usage.empty],
              ["Failed today", usage.failed],
              ["Tweets today", usage.tweets],
              ["Duplicates today", usage.duplicates],
              ["Pending classification", usage.pending],
              ["Days left at today's rate", balance === null || !usage.tweets
                ? "Unknown" : Math.floor(Math.max(0, balance) * 5000 / usage.tweets)],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border-2 border-ink bg-canvas p-3">
                <dt className="text-xs font-bold text-ink-muted">{label}</dt>
                <dd className="mt-1 break-words font-mono font-bold text-ink">{value}</dd>
              </div>
            ))}
          </dl>
          {(low || high) && (
            <p role="status" className="mt-3 text-sm font-bold text-danger">
              {low && "Balance at or below $0.02. Check your SocialData credit. "}
              {high && "At least 50 tweets returned today. Check the sync logs for repeated searches."}
            </p>
          )}
        </>
      ) : <p className="mt-2 text-sm">Usage unavailable. Refresh to try again.</p>}
    </section>
  );
}
