import { formatDaysMetric } from "@/lib/datetime";
import type { Dictionary } from "@/lib/i18n";
import type { Locale, TrackerMetrics } from "@/lib/types";

interface KeyMetricsStripProps {
  metrics: TrackerMetrics;
  dict: Dictionary;
  locale: Locale;
}

export function KeyMetricsStrip({
  metrics,
  dict,
  locale,
}: KeyMetricsStripProps) {
  const breakdown = metrics.breakdown;
  const breakdownParts = breakdown
    ? [
        {
          text: `${breakdown.regular} ${dict.metrics.regularUnit}`,
          tone: "text-gemini-blue",
        },
        ...(breakdown.banked > 0
          ? [
              {
                text: `${breakdown.banked} ${dict.metrics.bankedUnit}`,
                tone: "text-gemini-violet",
              },
            ]
          : []),
        ...(breakdown.both > 0
          ? [
              {
                text: `${breakdown.both} ${dict.metrics.hybridUnit}`,
                tone: "text-ink",
              },
            ]
          : []),
      ]
    : null;

  const cards = [
    {
      label: dict.metrics.totalResets,
      value: String(metrics.total),
      showBreakdown: Boolean(breakdownParts && breakdownParts.length > 0),
    },
    {
      label: dict.metrics.avgInterval,
      value: formatDaysMetric(metrics.avgIntervalDays, locale),
      showBreakdown: false,
    },
    {
      label: dict.metrics.longestWait,
      value: formatDaysMetric(metrics.longestWaitDays, locale),
      showBreakdown: false,
    },
  ];

  return (
    <section aria-labelledby="key-metrics-heading">
      <h2 id="key-metrics-heading" className="sr-only">
        {dict.metrics.totalResets}
      </h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {cards.map((card) => (
          <div key={card.label} className="neo-card p-5">
            <p className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-muted">
              {card.label}
            </p>
            <p className="mt-2 text-3xl font-extrabold tabular-nums tracking-tight text-ink sm:text-4xl">
              {card.value}
            </p>
            {card.showBreakdown && breakdownParts && (
              <p className="mt-2 flex flex-wrap items-center gap-x-1.5 font-mono text-xs font-semibold text-ink-muted">
                {breakdownParts.map((part, idx) => (
                  <span key={part.text} className="inline-flex items-center gap-1.5">
                    {idx > 0 && (
                      <span aria-hidden="true" className="text-ink/30">
                        ·
                      </span>
                    )}
                    <span className={part.tone}>{part.text}</span>
                  </span>
                ))}
              </p>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
