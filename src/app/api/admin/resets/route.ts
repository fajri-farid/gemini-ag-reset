import { after, NextResponse } from "next/server";
import { z } from "zod";
import { normalizeResetKind, normalizeResetPlans } from "@/lib/reset-meta";
import { verifyAdminRequest } from "@/lib/server/admin-auth";
import { revalidatePublicResets } from "@/lib/server/public-data";
import { drainPushJobsSafely } from "@/lib/server/push-outbox";
import { isWebPushConfigured } from "@/lib/server/push-service";
import { getResetRepository } from "@/lib/server/reset-repository";
import {
  buildCanonicalTweetUrl,
  extractTweetIdFromUrl,
} from "@/lib/tweet-url";

const CreateManualResetSchema = z.object({
  tweetUrlOrId: z.string().trim().min(1, "Tweet URL or ID is required."),
  tweetText: z
    .string()
    .trim()
    .min(1, "Tweet text is required.")
    .max(4000, "Tweet text is too long."),
  summary: z.string().trim().max(300).nullable().optional(),
  kind: z.enum(["regular", "banked", "both"]).optional(),
  plans: z.array(z.string().trim().min(1).max(24)).max(5).optional(),
  resetAt: z
    .string()
    .trim()
    .refine(
      (value) => !Number.isNaN(new Date(value).getTime()),
      "Invalid resetAt timestamp.",
    ),
  sendPush: z.boolean().optional().default(false),
});

export async function GET(request: Request) {
  const auth = await verifyAdminRequest(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const repo = getResetRepository();
  const [resets, syncStatus, usage] = await Promise.all([
    repo.listResets(),
    repo.getSyncStatus(),
    repo.social.usage().catch(() => null),
  ]);

  return NextResponse.json({ resets, syncStatus, usage }, {
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function POST(request: Request) {
  const auth = await verifyAdminRequest(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 },
    );
  }

  const parsed = CreateManualResetSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Validation failed.",
        issues: parsed.error.issues.map((issue) => issue.message),
      },
      { status: 400 },
    );
  }

  const tweetId = extractTweetIdFromUrl(parsed.data.tweetUrlOrId);
  if (!tweetId) {
    return NextResponse.json(
      { error: "Invalid X/Twitter status URL or numeric tweet ID." },
      { status: 400 },
    );
  }

  const repo = getResetRepository();
  const pushRequested = parsed.data.sendPush && isWebPushConfigured();
  const reset = await repo.upsertReset({
    ...(pushRequested ? { notify: "requested" as const } : {}),
    tweetId,
    tweetUrl: buildCanonicalTweetUrl(tweetId),
    tweetText: parsed.data.tweetText,
    summary: parsed.data.summary?.trim() || null,
    kind: normalizeResetKind(parsed.data.kind),
    plans: normalizeResetPlans(parsed.data.plans),
    confidence: 1,
    source: "manual",
    resetAt: new Date(parsed.data.resetAt).toISOString(),
  });

  revalidatePublicResets();

  if (pushRequested) after(drainPushJobsSafely);

  return NextResponse.json({ reset, pushRequested }, { status: 201 });
}
