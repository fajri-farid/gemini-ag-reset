import { NextResponse } from "next/server";
import { verifyAdminRequest } from "@/lib/server/admin-auth";
import { getResetRepository } from "@/lib/server/reset-repository";
import {
  createSyncRunId,
  describeSyncError,
  syncRequestFailure,
} from "@/lib/server/sync-diagnostics";

export async function GET(request: Request) {
  const auth = await verifyAdminRequest(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const url = new URL(request.url);
  const rawLimit = url.searchParams.get("limit");
  const parsedLimit = rawLimit ? Number(rawLimit) : undefined;

  try {
    const repo = getResetRepository();
    const logs = await repo.listSyncLogs(parsedLimit);
    return NextResponse.json({ logs }, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    const context = { runId: createSyncRunId(), trigger: "admin" } as const;
    const issue = describeSyncError("read_sync_logs", error);
    return NextResponse.json(syncRequestFailure(context, issue, 503), { status: 503 });
  }
}
