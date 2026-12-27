import { after, NextResponse } from "next/server";
import { z } from "zod";
import { verifyAdminRequest } from "@/lib/server/admin-auth";
import { revalidatePublicTrackerStatus } from "@/lib/server/public-data";
import { drainPushJobsSafely } from "@/lib/server/push-outbox";
import { isWebPushConfigured } from "@/lib/server/push-service";
import {
  createSyncIssue,
  createSyncRunId,
  describeSyncError,
  syncRequestFailure,
} from "@/lib/server/sync-diagnostics";
import { runSync } from "@/lib/server/sync-service";

const TriggerSyncSchema = z.object({
  dryRun: z.boolean().optional().default(false),
});

export const maxDuration = 60;

export async function POST(request: Request) {
  const context = { runId: createSyncRunId(), trigger: "admin" } as const;
  let auth: Awaited<ReturnType<typeof verifyAdminRequest>>;
  try {
    auth = await verifyAdminRequest(request);
  } catch (error) {
    const issue = describeSyncError("authorize_admin", error);
    return NextResponse.json(syncRequestFailure(context, issue, 503), { status: 503 });
  }
  if (!auth.ok) {
    const code = auth.status === 503 ? "missing_config" : auth.status === 403 ? "forbidden" : "unauthorized";
    const issue = createSyncIssue("authorize_admin", code, { message: auth.error });
    return NextResponse.json(syncRequestFailure(context, issue, auth.status), { status: auth.status });
  }

  let body: unknown = {};
  try {
    const rawBody = await request.text();
    if (rawBody.trim()) body = JSON.parse(rawBody);
  } catch {
    const issue = createSyncIssue("read_admin_request", "invalid_request", {
      message: "Invalid JSON request body.",
    });
    return NextResponse.json(syncRequestFailure(context, issue, 400), { status: 400 });
  }

  const parsed = TriggerSyncSchema.safeParse(body);
  if (!parsed.success) {
    const issue = createSyncIssue("read_admin_request", "invalid_request", { message: "Validation failed." });
    return NextResponse.json(syncRequestFailure(context, issue, 400), { status: 400 });
  }

  const dryRun = parsed.data.dryRun;
  if (!dryRun) after(drainPushJobsSafely);
  const result = await runSync({
    trigger: dryRun ? "admin_dry_run" : "admin_live",
    runId: context.runId,
    dryRun,
    notifyNewResets: !dryRun && isWebPushConfigured(),
    onRevalidate: revalidatePublicTrackerStatus,
  });

  return NextResponse.json({
    ok: !result.paused && result.log.status === "ok",
    skipped: result.skipped,
    runId: result.log.id,
    dryRun,
    log: result.log,
    savedResets: result.savedResets,
  });
}
