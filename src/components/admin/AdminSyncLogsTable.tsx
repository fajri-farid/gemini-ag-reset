"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Eye, X } from "lucide-react";
import { formatDurationMs, formatTimestamp } from "@/lib/datetime";
import { formatResetPlanBadge } from "@/lib/reset-meta";
import { formatSyncIssue, formatSyncLogFailure } from "@/lib/sync-diagnostics";
import { buildCanonicalTweetUrl } from "@/lib/tweet-url";
import type { SyncLog } from "@/lib/types";

interface AdminSyncLogsTableProps {
  logs: SyncLog[];
  loadError?: string;
}

export function AdminSyncLogsTable({ logs, loadError }: AdminSyncLogsTableProps) {
  const [filter, setFilter] = useState<"all" | "error">("all");
  const [selectedLog, setSelectedLog] = useState<SyncLog | null>(null);
  const detailsDialogRef = useRef<HTMLDialogElement>(null);

  const errorCount = logs.filter((log) => log.status === "error").length;
  const visibleLogs =
    filter === "error" ? logs.filter((log) => log.status === "error") : logs;

  useEffect(() => {
    const dialog = detailsDialogRef.current;
    if (selectedLog && dialog && !dialog.open) {
      dialog.showModal();
    }
  }, [selectedLog]);

  const handleDialogClose = (
    event: React.SyntheticEvent<HTMLDialogElement>,
  ) => {
    event.currentTarget.returnValue = "";
    setSelectedLog(null);
  };

  return (
    <section
      aria-labelledby="admin-logs-heading"
      className="neo-card p-5 sm:p-6"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2
            id="admin-logs-heading"
            className="text-lg font-extrabold tracking-tight text-ink sm:text-xl"
          >
            Recent Sync Logs (Max 50)
          </h2>
        </div>

        <div
          className="inline-flex w-fit overflow-hidden rounded-lg border-2 border-ink bg-surface shadow-[2px_2px_0px_#111111]"
          role="group"
          aria-label="Filter sync logs"
        >
          <button
            type="button"
            aria-pressed={filter === "all"}
            onClick={() => setFilter("all")}
            className={`px-3 py-1.5 font-mono text-xs font-bold transition-colors ${
              filter === "all"
                ? "bg-gemini-blue text-white"
                : "bg-surface text-ink hover:bg-gemini-tint"
            }`}
          >
            All ({logs.length})
          </button>
          <button
            type="button"
            aria-pressed={filter === "error"}
            onClick={() => setFilter("error")}
            className={`border-l-2 border-ink px-3 py-1.5 font-mono text-xs font-bold transition-colors ${
              filter === "error"
                ? "bg-danger text-white"
                : "bg-surface text-ink hover:bg-red-50"
            }`}
          >
            Error Only ({errorCount})
          </button>
        </div>
      </div>

      {loadError && (
        <p role="status" className="mt-4 rounded-lg border-2 border-danger bg-red-50 p-3 text-sm text-danger">
          {loadError}
        </p>
      )}

      {visibleLogs.length === 0 && !loadError && (
        <div className="mt-5 rounded-xl border-2 border-dashed border-ink/25 bg-surface-muted/40 p-6 text-center text-sm text-ink-muted">
          {filter === "error" ? "No error logs recorded." : "No sync runs logged yet."}
        </div>
      )}

      {visibleLogs.length > 0 && (
        <div
          role="region"
          aria-labelledby="admin-logs-heading"
          tabIndex={0}
          className="mt-5 overflow-x-auto rounded-xl border-2 border-ink"
        >
          <table className="w-full min-w-[720px] border-collapse text-left">
            <thead>
              <tr className="border-b-2 border-ink bg-canvas font-mono text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                <th scope="col" className="px-3 py-2.5">Result</th>
                <th scope="col" className="px-3 py-2.5">Ran At (UTC)</th>
                <th scope="col" className="px-3 py-2.5">Trigger</th>
                <th scope="col" className="px-3 py-2.5">Fetched / Saved / Skipped</th>
                <th scope="col" className="px-3 py-2.5">Duration</th>
                <th scope="col" className="px-3 py-2.5">Details</th>
              </tr>
            </thead>
            <tbody>
              {visibleLogs.map((log) => (
                <tr
                  key={log.id}
                  className="border-b border-ink/15 align-middle last:border-b-0"
                >
                  <td className="min-w-52 px-3 py-3">
                    <span
                      className={`inline-block rounded border border-ink px-2 py-0.5 font-mono text-[11px] font-bold uppercase ${
                        log.status === "ok"
                          ? "bg-reset-live text-ink"
                          : "bg-danger text-white"
                      }`}
                    >
                      {log.status}
                    </span>
                    {log.status === "error" && (
                      <p className="mt-1 max-w-56 text-xs font-semibold break-words text-danger">
                        {formatSyncLogFailure(log)}
                      </p>
                    )}
                    {log.warnings?.[0] && (
                      <p className="mt-1 max-w-56 text-xs text-ink-muted">
                        Warning · {formatSyncIssue(log.warnings[0])}
                      </p>
                    )}
                  </td>
                  <td className="px-3 py-3 font-mono text-xs text-ink whitespace-nowrap">
                    {formatTimestamp(log.ranAt, "en", "UTC")}
                  </td>
                  <td className="px-3 py-3 font-mono text-xs font-bold text-ink whitespace-nowrap">
                    {log.trigger}
                  </td>
                  <td className="px-3 py-3 font-mono text-xs text-ink whitespace-nowrap">
                    {log.fetchedCount} / {log.savedCount} /{" "}
                    {log.skippedCount}
                  </td>
                  <td className="px-3 py-3 font-mono text-xs text-ink-muted whitespace-nowrap">
                    {formatDurationMs(log.durationMs)}
                  </td>
                  <td className="px-3 py-3 text-xs whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setSelectedLog(log)}
                      className="inline-flex items-center gap-1.5 rounded-lg border-2 border-ink bg-surface px-2.5 py-1 font-mono text-[11px] font-bold text-ink shadow-[2px_2px_0px_#111111] transition-colors hover:bg-gemini-tint"
                    >
                      <Eye className="h-3.5 w-3.5 text-gemini-blue" aria-hidden="true" />
                      Details
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <dialog
        ref={detailsDialogRef}
        aria-labelledby="sync-log-details-dialog-title"
        onClose={handleDialogClose}
        {...({ closedby: "any" } as Record<string, string>)}
        className="m-auto w-[min(94vw,48rem)] max-h-[85vh] overflow-hidden rounded-xl border-2 border-ink bg-surface p-0 text-ink shadow-[5px_5px_0px_#111111]"
      >
        {selectedLog && (
          <div className="flex max-h-[85vh] flex-col">
            <div className="flex items-start justify-between gap-4 border-b-2 border-ink bg-canvas px-5 py-4 sm:px-6">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded border-[1.5px] border-ink px-2 py-0.5 font-mono text-[11px] font-bold uppercase ${
                      selectedLog.status === "ok"
                        ? "bg-reset-live text-ink"
                        : "bg-danger text-white"
                    }`}
                  >
                    {selectedLog.status}
                  </span>
                  <span className="rounded border-[1.5px] border-ink bg-surface px-2 py-0.5 font-mono text-[11px] font-bold text-ink">
                    {selectedLog.trigger}
                  </span>
                </div>

                <h1
                  id="sync-log-details-dialog-title"
                  className="mt-2 text-lg font-extrabold tracking-tight text-ink sm:text-xl"
                >
                  Sync Log Details
                </h1>

                <p className="mt-1 font-mono text-xs text-ink-muted">
                  {formatTimestamp(selectedLog.ranAt, "en", "UTC")} · Duration:{" "}
                  <strong className="text-ink">
                    {formatDurationMs(selectedLog.durationMs)}
                  </strong>{" "}
                  · Fetched {selectedLog.fetchedCount} / Saved{" "}
                  {selectedLog.savedCount} / Skipped {selectedLog.skippedCount}
                </p>
              </div>

              <form method="dialog">
                <button
                  type="submit"
                  value="close"
                  autoFocus
                  aria-label="Close sync log details"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg border-2 border-ink bg-surface text-ink shadow-[2px_2px_0px_#111111] transition-colors hover:bg-surface-muted"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </form>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6 sm:py-5">
              <div className="text-xs text-ink-muted">
                Run ID <code className="select-all break-all text-ink">{selectedLog.id}</code>
              </div>

              {selectedLog.status === "error" && (
                <div className="space-y-1 rounded-lg border-2 border-danger bg-red-50 p-3.5 text-xs text-danger">
                  <p className="font-bold">{formatSyncLogFailure(selectedLog)}</p>
                  {selectedLog.failure && (
                    <>
                      <p className="break-words">{selectedLog.failure.message}</p>
                      <p className="font-mono">
                        {selectedLog.failure.stage} · {selectedLog.failure.code}
                        {selectedLog.failure.durationMs !== undefined && (
                          <> · {formatDurationMs(selectedLog.failure.durationMs)}</>
                        )}
                      </p>
                    </>
                  )}
                </div>
              )}

              {selectedLog.warnings && selectedLog.warnings.length > 0 && (
                <ul aria-label="Sync warnings" className="space-y-2 rounded-lg border border-ink/25 bg-canvas p-3 text-xs">
                  {selectedLog.warnings.map((warning) => (
                    <li key={`${warning.operation}-${warning.code}`}>
                      <p className="font-semibold">{formatSyncIssue(warning)}</p>
                      <p className="text-ink-muted">{warning.message}</p>
                    </li>
                  ))}
                </ul>
              )}

              {selectedLog.evaluatedTweets.length === 0 && selectedLog.status === "ok" && (
                <p className="rounded-lg border-2 border-dashed border-ink/25 bg-surface-muted/40 p-5 text-center text-sm text-ink-muted">
                  No tweets were evaluated during this run.
                </p>
              )}

              {selectedLog.evaluatedTweets.length > 0 && (
                <div className="space-y-3">
                  <p className="font-mono text-xs font-bold uppercase tracking-wider text-ink-muted">
                    Evaluated Tweets ({selectedLog.evaluatedTweets.length})
                  </p>
                  <ul className="space-y-3">
                    {selectedLog.evaluatedTweets.map((tweet) => (
                      <li
                        key={`${selectedLog.id}-${tweet.tweetId}`}
                        className="rounded-xl border-2 border-ink bg-canvas p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <a
                            href={buildCanonicalTweetUrl(tweet.tweetId)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-mono text-xs font-bold text-gemini-blue hover:text-gemini-blue-hover"
                          >
                            <span>tweet/{tweet.tweetId}</span>
                            <ArrowUpRight
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          </a>

                          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] font-bold">
                            <span
                              className={`rounded border border-ink px-2 py-0.5 ${
                                tweet.isReset
                                  ? "bg-reset-live text-ink"
                                  : "bg-surface-muted text-ink-muted"
                              }`}
                            >
                              is_reset: {String(tweet.isReset)}
                            </span>
                            {tweet.kind && tweet.kind !== "none" && (
                              <span
                                className={`rounded border border-ink px-2 py-0.5 ${
                                  tweet.kind === "banked"
                                    ? "bg-banked-tint text-gemini-violet"
                                    : tweet.kind === "both"
                                      ? "badge-reset-both text-white"
                                      : "bg-gemini-tint text-gemini-blue"
                                }`}
                              >
                                kind: {tweet.kind}
                              </span>
                            )}
                            {formatResetPlanBadge(tweet.plans, "en") && (
                              <span className="rounded border border-ink bg-plan-pill px-2 py-0.5 text-ink">
                                plans: {formatResetPlanBadge(tweet.plans, "en")}
                              </span>
                            )}
                            <span className="rounded border border-ink bg-surface px-2 py-0.5 text-ink">
                              confidence: {tweet.confidence.toFixed(2)} (
                              {Math.round(tweet.confidence * 100)}%)
                            </span>
                            <span
                              className={`rounded border border-ink px-2 py-0.5 ${
                                tweet.saved
                                  ? "bg-gemini-blue text-white"
                                  : "bg-surface-muted text-ink-muted"
                              }`}
                            >
                              {tweet.saved
                                ? "SAVED"
                                : selectedLog.trigger === "admin_dry_run" &&
                                    tweet.isReset &&
                                    tweet.confidence >= 0.85
                                  ? "WOULD SAVE"
                                  : "SKIPPED"}
                            </span>
                          </div>
                        </div>

                        {tweet.summary && (
                          <p className="mt-2 text-xs font-semibold text-gemini-blue">
                            {tweet.summary}
                          </p>
                        )}
                        <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-ink">
                          {tweet.textPreview}
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div className="flex justify-end border-t-2 border-ink bg-canvas px-5 py-3 sm:px-6">
              <form method="dialog">
                <button
                  type="submit"
                  value="close"
                  className="neo-interactive bg-surface px-4 py-1.5 font-mono text-xs font-bold text-ink hover:bg-surface-muted"
                >
                  Close
                </button>
              </form>
            </div>
          </div>
        )}
      </dialog>
    </section>
  );
}
