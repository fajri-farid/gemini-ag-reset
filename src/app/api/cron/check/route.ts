import { after, NextResponse } from "next/server";
import { verifyCronRequest } from "@/lib/server/cron-auth";
import { isFirebaseAdminConfigured } from "@/lib/server/firebase-admin";
import { revalidatePublicTrackerStatus } from "@/lib/server/public-data";
import { drainPushJobsSafely } from "@/lib/server/push-outbox";
import { isWebPushConfigured } from "@/lib/server/push-service";
import { pruneRateLimitBuckets } from "@/lib/server/rate-limit";
import {
  createSyncIssue,
  createSyncRunId,
  syncRequestFailure,
} from "@/lib/server/sync-diagnostics";
import { runSync } from "@/lib/server/sync-service";

export const maxDuration = 60;

export async function POST(request: Request) {
  const context = { runId: createSyncRunId(), trigger: "cron" } as const;
  const auth = verifyCronRequest(request);
  if (!auth.ok) {
    const code = auth.status === 503 ? "missing_config" : "unauthorized";
    const issue = createSyncIssue("authorize_cron", code, { message: auth.error });
    return NextResponse.json(syncRequestFailure(context, issue, auth.status), { status: auth.status });
  }
  if (!isFirebaseAdminConfigured()) {
    const issue = createSyncIssue("configure_firestore", "missing_config", {
      message: "Firebase Admin is not configured.",
    });
    return NextResponse.json(syncRequestFailure(context, issue, 503), { status: 503 });
  }

  after(async () => {
    try {
      await pruneRateLimitBuckets();
    } catch {
      console.error("Rate limit bucket cleanup failed.");
    }
  });

  after(drainPushJobsSafely);
  const result = await runSync({
    ...context,
    dryRun: false,
    notifyNewResets: isWebPushConfigured(),
    onRevalidate: revalidatePublicTrackerStatus,
  });

  // A provider cooldown should not send a false recovery notification.
  if (result.paused) {
    return NextResponse.json({ ok: false, skipped: result.skipped, runId: result.log.id }, { status: 503 });
  }
  const ok = result.log.status === "ok";
  const httpStatus = ok ? 200 : 502;
  return NextResponse.json(
    {
      ok,
      skipped: result.skipped,
      runId: result.log.id,
      httpStatus,
      savedCount: result.savedResets.length,
      log: result.log,
    },
    { status: httpStatus },
  );
}
