import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { FieldPath, type DocumentSnapshot, type Timestamp } from "firebase-admin/firestore";
import { sendNotification } from "web-push";
import { buildResetPushPayload, buildTestPushPayload, type PushNotificationPayload, type PushSubscriptionInput, type StoredPushSubscription } from "@/lib/push";
import { getSiteOrigin } from "@/lib/site-url";
import type { Locale, ResetRecord } from "@/lib/types";
import { getAdminFirestore, isFirebaseAdminConfigured } from "./firebase-admin";
import { subscribeSchema, validVapidKeys } from "./push-request";

export const PUSH_SUBSCRIPTIONS_COLLECTION = "push_subscriptions";
export const PUSH_PAGE_SIZE = 50;
export const PUSH_DELIVERY_TTL_SECONDS = 12 * 60 * 60;
export const PUSH_DELIVERY_TIMEOUT_MS = 8_000;
export const PUSH_DELIVERY_URGENCY = "high" as const;
export const PUSH_INLINE_RETRY_DELAY_MS = 500;
type ResetForPush = Pick<ResetRecord, "tweetId" | "tweetText" | "summary" | "kind" | "plans">;
export interface PushSubscriptionRotationProof {
  endpoint: string;
  auth: string;
}
export interface PushSubscriptionUpsertInput {
  endpoint: string;
  keys: PushSubscriptionInput["keys"];
  locale?: Locale;
}

export function hashPushEndpoint(endpoint: string): string {
  return createHash("sha256").update(endpoint.trim()).digest("hex");
}

function getVapidConfig() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? "";
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() ?? "";
  const subject = process.env.VAPID_SUBJECT?.trim() || getSiteOrigin();
  if (!publicKey || !privateKey || !validVapidKeys(publicKey, privateKey)) return null;

  try {
    const contact = new URL(subject);
    if (contact.protocol !== "https:" && !(contact.protocol === "mailto:" && contact.pathname)) return null;
  } catch {
    return null;
  }
  return { publicKey, privateKey, subject };
}

export function isWebPushConfigured(): boolean {
  return isFirebaseAdminConfigured() && getVapidConfig() !== null;
}

function matchesAuth(stored: unknown, supplied: string): boolean {
  if (typeof stored !== "string") return false;
  const expected = Buffer.from(stored);
  const actual = Buffer.from(supplied);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export interface PushSender {
  send(subscription: PushSubscriptionInput, payload: PushNotificationPayload): Promise<void>;
}

type PushRecipient = StoredPushSubscription & { version?: Timestamp };

function readRecipient(doc: DocumentSnapshot): PushRecipient | null {
  const data = doc.data();
  if (!data) return null;
  const parsed = subscribeSchema.safeParse({
    endpoint: data.endpoint,
    keys: data.keys,
    locale: data.locale === "id" ? "id" : "en",
  });
  if (!parsed.success) return null;
  return {
    ...parsed.data,
    id: doc.id,
    createdAt: typeof data.createdAt === "string" ? data.createdAt : "",
    updatedAt: typeof data.updatedAt === "string" ? data.updatedAt : "",
    version: doc.updateTime,
  };
}

export function getPushSubscriptionRepository() {
  const db = getAdminFirestore();
  const collection = db.collection(PUSH_SUBSCRIPTIONS_COLLECTION);

  return {
    async upsert(
      input: PushSubscriptionUpsertInput,
      existingOnly: boolean,
      previousSubscription?: PushSubscriptionRotationProof,
    ): Promise<boolean> {
      const id = hashPushEndpoint(input.endpoint);
      const ref = collection.doc(id);
      const oldId = previousSubscription ? hashPushEndpoint(previousSubscription.endpoint) : null;
      const oldRef = oldId && oldId !== id ? collection.doc(oldId) : null;

      return db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const oldSnap = oldRef ? await tx.get(oldRef) : null;
        const previous = snap.data();
        if (!previous && existingOnly) return false;
        if (previous && !matchesAuth(previous.keys?.auth, input.keys.auth)) return false;

        const oldData = oldSnap?.data();
        const canRotateOld = Boolean(
          oldRef &&
            oldData &&
            previousSubscription &&
            matchesAuth(oldData.keys?.auth, previousSubscription.auth),
        );
        const inheritedLocale: Locale | undefined =
          canRotateOld && (oldData?.locale === "id" || oldData?.locale === "en")
            ? oldData.locale
            : undefined;
        const existingLocale: Locale | undefined =
          previous?.locale === "id" || previous?.locale === "en"
            ? previous.locale
            : undefined;
        const resolvedLocale: Locale = input.locale ?? inheritedLocale ?? existingLocale ?? "en";

        const unchanged =
          previous?.keys?.p256dh === input.keys.p256dh && previous.locale === resolvedLocale;
        if (!unchanged) {
          const now = new Date().toISOString();
          tx.set(ref, {
            endpoint: input.endpoint,
            keys: input.keys,
            locale: resolvedLocale,
            id: ref.id,
            createdAt: previous?.createdAt ?? now,
            updatedAt: now,
          });
        }
        if (canRotateOld && oldRef) {
          tx.delete(oldRef);
        }
        return true;
      });
    },

    async removeByEndpoint(endpoint: string, auth: string): Promise<boolean> {
      const ref = collection.doc(hashPushEndpoint(endpoint));
      return db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists) return true;
        if (!matchesAuth(snap.get("keys.auth"), auth)) return false;
        tx.delete(ref);
        return true;
      });
    },

    async page(cursor: string | null, retryIds: string[]) {
      if (retryIds.length) {
        const docs = await db.getAll(...retryIds.map((id) => collection.doc(id)));
        return { docs, nextCursor: cursor, hasMore: true };
      }
      const query = collection.orderBy(FieldPath.documentId()).limit(PUSH_PAGE_SIZE + 1);
      const snap = await (cursor === null ? query : query.startAfter(cursor)).get();
      const docs = snap.docs.slice(0, PUSH_PAGE_SIZE);
      return {
        docs,
        nextCursor: docs.at(-1)?.id ?? cursor,
        hasMore: snap.size > PUSH_PAGE_SIZE,
      };
    },

    async removeExpired(recipients: readonly PushRecipient[]) {
      const results = await Promise.allSettled(recipients.map((recipient) =>
        collection.doc(recipient.id).delete({ lastUpdateTime: recipient.version }),
      ));
      return results.filter((result) => result.status === "fulfilled").length;
    },

    async count() {
      return (await collection.count().get()).data().count;
    },
  };
}

export function buildPushRequestOptions(
  payload: Pick<PushNotificationPayload, "tag">,
  vapid: NonNullable<ReturnType<typeof getVapidConfig>>,
) {
  return {
    TTL: PUSH_DELIVERY_TTL_SECONDS,
    timeout: PUSH_DELIVERY_TIMEOUT_MS,
    urgency: PUSH_DELIVERY_URGENCY,
    topic: createHash("sha256").update(payload.tag).digest("base64url").slice(0, 32),
    vapidDetails: vapid,
  };
}

export function createDefaultPushSender(): PushSender {
  const vapid = getVapidConfig();
  return {
    async send(subscription, payload) {
      if (!vapid) throw new Error("Web Push VAPID keys are not configured.");
      const parsed = subscribeSchema.safeParse(subscription);
      if (!parsed.success) throw new Error("Invalid push subscription.");

      await sendNotification(
        { endpoint: parsed.data.endpoint, keys: parsed.data.keys },
        JSON.stringify(payload),
        buildPushRequestOptions(payload, vapid),
      );
    },
  };
}

function classifyPushErrorBucket(reason: unknown): {
  kind: "expired" | "retry" | "failed";
  bucket: string;
} {
  const err = reason as { statusCode?: unknown; code?: unknown; name?: unknown } | null;
  const status = typeof err?.statusCode === "number" ? err.statusCode : undefined;
  if (status === 404 || status === 410) {
    return { kind: "expired", bucket: String(status) };
  }
  if (!status || status === 429 || status >= 500) {
    const code = typeof err?.code === "string" && err.code.trim() ? err.code.trim() : null;
    const isTimeout =
      code === "ETIMEDOUT" ||
      code === "ESOCKETTIMEDOUT" ||
      err?.name === "TimeoutError" ||
      err?.name === "AbortError";
    return {
      kind: "retry",
      bucket: status ? String(status) : isTimeout ? "timeout" : "network",
    };
  }
  return { kind: "failed", bucket: String(status) };
}

function sleepMs(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function sendResetPushPage(
  reset: ResetForPush,
  recipients: readonly PushRecipient[],
  sender: PushSender,
  options?: { maxInlineRetries?: number; retryDelayMs?: number },
) {
  const payloads = {
    en: buildResetPushPayload(reset, "en"),
    id: buildResetPushPayload(reset, "id"),
  };
  const maxInlineRetries = options?.maxInlineRetries ?? 1;
  const retryDelayMs = options?.retryDelayMs ?? PUSH_INLINE_RETRY_DELAY_MS;

  const expired: PushRecipient[] = [];
  const statusCounts: Record<string, number> = {};
  let accepted = 0;
  let failed = 0;
  let pending: PushRecipient[] = [...recipients];

  for (let attempt = 0; attempt <= maxInlineRetries && pending.length > 0; attempt += 1) {
    if (attempt > 0) {
      await sleepMs(retryDelayMs);
    }

    const outcomes = await Promise.allSettled(
      pending.map((recipient) => sender.send(recipient, payloads[recipient.locale])),
    );
    const nextPending: PushRecipient[] = [];

    outcomes.forEach((outcome, index) => {
      const recipient = pending[index];
      if (outcome.status === "fulfilled") {
        accepted += 1;
        return;
      }

      const classified = classifyPushErrorBucket(outcome.reason);
      if (classified.kind === "retry" && attempt < maxInlineRetries) {
        nextPending.push(recipient);
        return;
      }

      statusCounts[classified.bucket] = (statusCounts[classified.bucket] ?? 0) + 1;
      if (classified.kind === "expired") expired.push(recipient);
      else if (classified.kind === "retry") nextPending.push(recipient);
      else failed += 1;
    });

    pending = nextPending;
  }

  return {
    accepted,
    failed,
    expired,
    retryIds: pending.map((recipient) => recipient.id),
    statusCounts,
  };
}

export async function loadPushPage(
  repository: ReturnType<typeof getPushSubscriptionRepository>,
  cursor: string | null,
  retryIds: string[],
  createdAt: number,
) {
  const { docs, nextCursor, hasMore } = await repository.page(cursor, retryIds);
  const recipients: PushRecipient[] = [];
  let skipped = 0;
  const cutoff = new Date(createdAt).toISOString();
  for (const doc of docs) {
    if (!doc.exists) continue;
    const recipient = readRecipient(doc);
    if (!recipient) skipped += 1;
    else if (recipient.createdAt <= cutoff) recipients.push(recipient);
  }
  return { recipients, nextCursor, hasMore, skipped };
}

export async function sendTestPushToSubscription(
  subscription: PushSubscriptionInput,
  options?: { sender?: PushSender; latestReset?: ResetForPush | null },
): Promise<void> {
  const sender = options?.sender ?? createDefaultPushSender();
  const payload = buildTestPushPayload(subscription.locale, options?.latestReset);
  await sender.send(subscription, payload);
}
