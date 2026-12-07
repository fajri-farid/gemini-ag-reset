import "server-only";
import { randomUUID } from "node:crypto";
import {
  SYNC_ISSUE_LABELS,
  SYNC_OPERATIONS,
  type SyncIssue,
  type SyncIssueCode,
  type SyncOperation,
} from "@/lib/sync-diagnostics";
import type { SyncTrigger } from "@/lib/types";
import { sanitizeErrorMessage } from "./error-sanitizer";

export interface SyncRunContext {
  runId: string;
  trigger: SyncTrigger | "admin";
}

export function createSyncRunId(ranAt = new Date().toISOString()): string {
  return `${ranAt.replace(/[:.]/g, "-")}-${randomUUID().slice(0, 8)}`;
}

export class SyncProviderError extends Error {
  constructor(
    readonly code: SyncIssueCode,
    message: string,
    readonly upstreamHttpStatus?: number,
  ) {
    super(message);
  }
}

const UPSTREAM_HTTP_CODES: Partial<Record<number, SyncIssueCode>> = {
  400: "invalid_request",
  401: "unauthorized",
  402: "insufficient_credits",
  403: "forbidden",
  404: "not_found",
  408: "timeout",
  422: "invalid_request",
  429: "rate_limited",
};

export function upstreamHttpError(
  source: "SocialData" | "Gemini",
  status: number,
  providerCode?: unknown,
): SyncProviderError {
  const code = status === 429 && providerCode === "quota_exceeded"
    ? "quota_exceeded"
    : UPSTREAM_HTTP_CODES[status] ?? (status >= 500 ? "upstream_error" : "http_error");

  return new SyncProviderError(code, `${source} API responded with HTTP ${status}`, status);
}

const FIRESTORE_ERROR_CODES: Partial<Record<number, SyncIssueCode>> = {
  4: "timeout",
  7: "forbidden",
  8: "quota_exceeded",
  14: "unavailable",
  16: "unauthorized",
};

export function createSyncIssue(
  operation: SyncOperation,
  code: SyncIssueCode,
  details: { message?: string; upstreamHttpStatus?: number; durationMs?: number } = {},
): SyncIssue {
  const { stage, source, label } = SYNC_OPERATIONS[operation];
  const message = details.message ?? (
    code === "operation_failed" ? `${label} failed.` : `${SYNC_ISSUE_LABELS[code]}.`
  );

  return {
    operation,
    stage,
    source,
    code,
    message: sanitizeErrorMessage(message),
    ...(details.upstreamHttpStatus !== undefined && {
      upstreamHttpStatus: details.upstreamHttpStatus,
    }),
    ...(details.durationMs !== undefined && { durationMs: details.durationMs }),
  };
}

export function describeSyncError(
  operation: SyncOperation,
  error: unknown,
  durationMs?: number,
): SyncIssue {
  if (error instanceof SyncProviderError) {
    return createSyncIssue(operation, error.code, {
      message: error.message,
      upstreamHttpStatus: error.upstreamHttpStatus,
      durationMs,
    });
  }

  const firestoreCode = SYNC_OPERATIONS[operation].stage === "db" &&
    error && typeof error === "object" && "code" in error && typeof error.code === "number"
    ? FIRESTORE_ERROR_CODES[error.code]
    : undefined;

  return createSyncIssue(operation, firestoreCode ?? "operation_failed", { durationMs });
}

export function readStoredSyncIssue(value: unknown): SyncIssue | undefined {
  if (!value || typeof value !== "object") return undefined;

  const { operation, code, message, upstreamHttpStatus, durationMs } = value as Record<string, unknown>;
  if (
    typeof operation !== "string" || !Object.hasOwn(SYNC_OPERATIONS, operation) ||
    typeof code !== "string" || !Object.hasOwn(SYNC_ISSUE_LABELS, code) ||
    typeof message !== "string"
  ) {
    return undefined;
  }

  return createSyncIssue(operation as SyncOperation, code as SyncIssueCode, {
    message,
    upstreamHttpStatus: typeof upstreamHttpStatus === "number" &&
      Number.isInteger(upstreamHttpStatus) && upstreamHttpStatus >= 100 && upstreamHttpStatus <= 599
      ? upstreamHttpStatus
      : undefined,
    durationMs: typeof durationMs === "number" && Number.isFinite(durationMs) && durationMs >= 0
      ? durationMs
      : undefined,
  });
}

export function logSyncStage(context: SyncRunContext, operation: SyncOperation): void {
  const { stage, source } = SYNC_OPERATIONS[operation];
  console.info(JSON.stringify({ event: "sync.stage", ...context, stage, source, operation }));
}

export function reportSyncIssue(
  context: SyncRunContext,
  issue: SyncIssue,
  options: { warning?: boolean; responseStatus?: number } = {},
): void {
  const { warning, responseStatus } = options;
  const entry = JSON.stringify({
    event: warning ? "sync.warning" : "sync.failed",
    ...context,
    ...issue,
    responseStatus,
  });
  if (warning) console.warn(entry);
  else console.error(entry);
}

export function syncRequestFailure(
  context: SyncRunContext,
  issue: SyncIssue,
  responseStatus: number,
) {
  reportSyncIssue(context, issue, { warning: responseStatus < 500, responseStatus });
  return {
    error: issue.message,
    runId: context.runId,
    httpStatus: responseStatus,
    failure: issue,
  };
}
