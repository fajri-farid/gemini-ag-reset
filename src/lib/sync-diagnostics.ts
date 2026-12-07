import type { SyncLog } from "./types";

export const SYNC_OPERATIONS = {
  authorize_cron: { stage: "auth", source: "Application", label: "Authorize cron" },
  authorize_admin: { stage: "auth", source: "Application", label: "Authorize admin" },
  read_admin_request: { stage: "request", source: "Application", label: "Read sync request" },
  configure_firestore: { stage: "db", source: "Firestore", label: "Initialize Firestore" },
  read_sync_status: { stage: "db", source: "Firestore", label: "Read sync status" },
  search_tweets: { stage: "x_fetch", source: "SocialData", label: "Search tweets" },
  classify_tweet: { stage: "gemini", source: "Gemini", label: "Classify tweet" },
  save_reset: { stage: "db", source: "Firestore", label: "Save reset" },
  update_sync_status: { stage: "db", source: "Firestore", label: "Update sync status" },
  write_sync_log: { stage: "db", source: "Firestore", label: "Write sync log" },
  read_sync_logs: { stage: "db", source: "Firestore", label: "Read sync logs" },
  prune_sync_logs: { stage: "db", source: "Firestore", label: "Prune sync logs" },
  revalidate_cache: { stage: "cache", source: "Application", label: "Refresh tracker cache" },
} as const;

export const SYNC_ISSUE_LABELS = {
  missing_config: "Configuration missing",
  unauthorized: "Authentication failed",
  forbidden: "Permission denied",
  insufficient_credits: "Insufficient credits",
  invalid_request: "Invalid request",
  not_found: "Resource not found",
  rate_limited: "Rate limited",
  quota_exceeded: "Quota exceeded",
  upstream_error: "Upstream error",
  http_error: "HTTP error",
  timeout: "Timed out",
  network_error: "Connection failed",
  invalid_response: "Invalid response",
  unavailable: "Service unavailable",
  operation_failed: "Operation failed",
} as const;

export type SyncOperation = keyof typeof SYNC_OPERATIONS;
export type SyncIssueCode = keyof typeof SYNC_ISSUE_LABELS;

export interface SyncIssue {
  operation: SyncOperation;
  stage: (typeof SYNC_OPERATIONS)[SyncOperation]["stage"];
  source: (typeof SYNC_OPERATIONS)[SyncOperation]["source"];
  code: SyncIssueCode;
  message: string;
  upstreamHttpStatus?: number;
  durationMs?: number;
}

export function formatSyncIssue(issue: SyncIssue): string {
  const reason = SYNC_ISSUE_LABELS[issue.code];
  let detail: string = reason;
  if (issue.upstreamHttpStatus) {
    const status = `HTTP ${issue.upstreamHttpStatus}`;
    detail = issue.code === "upstream_error" || issue.code === "http_error"
      ? status
      : `${reason} (${status})`;
  }

  return `${issue.source} · ${SYNC_OPERATIONS[issue.operation].label} · ${detail}`;
}

export function formatSyncLogFailure(log: SyncLog): string {
  if (log.failure) return formatSyncIssue(log.failure);
  return log.errorMessage ?? `Sync failed at ${log.errorStage}.`;
}
