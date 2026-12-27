import "server-only";
import { SocialStore } from "./social-store";
import type { Firestore } from "firebase-admin/firestore";
import { sortResetsDescending } from "@/lib/metrics";
import { normalizeResetKind, normalizeResetPlans } from "@/lib/reset-meta";
import { buildCanonicalTweetUrl } from "@/lib/tweet-url";
import type {
  EvaluatedTweetLog,
  ResetKind,
  ResetRecord,
  ResetSource,
  SyncLog,
  SyncStatus,
  SyncStatusState,
} from "@/lib/types";
import { getAdminFirestore, isFirebaseAdminConfigured } from "./firebase-admin";
import { createPushJob, PUSH_JOBS_COLLECTION } from "./push-outbox";
import {
  createSyncRunId,
  describeSyncError,
  readStoredSyncIssue,
  reportSyncIssue,
} from "./sync-diagnostics";

export const MAX_SYNC_LOGS = 50;

export const COLLECTIONS = {
  resets: "resets",
  syncStatus: "sync_status",
  syncLogs: "sync_logs",
} as const;

export const SYNC_STATUS_DOC_ID = "main";

export interface UpsertResetInput {
  notify?: "new" | "requested";
  tweetId: string;
  tweetUrl?: string;
  tweetText: string;
  summary?: string | null;
  confidence?: number | null;
  source: ResetSource;
  resetAt: string;
  kind?: ResetKind;
  plans?: string[];
}

export interface UpdateResetPatch {
  tweetText?: string;
  summary?: string | null;
  resetAt?: string;
  kind?: ResetKind;
  plans?: string[];
}

export interface UpdateSyncStatusPatch {
  lastCheckedAt?: string | null;
  lastSucceededAt?: string | null;
  lastSeenTweetId?: string | null;
  lastStatus?: SyncStatusState;
  lastErrorMessage?: string | null;
  trackingStartedAt?: string;
}

export type AppendSyncLogInput = Omit<SyncLog, "id"> & { id?: string };

export interface ResetRepository {
  readonly social: SocialStore;
  listResets(): Promise<ResetRecord[]>;
  getReset(tweetId: string): Promise<ResetRecord | null>;
  upsertReset(input: UpsertResetInput): Promise<ResetRecord>;
  updateReset(
    tweetId: string,
    patch: UpdateResetPatch,
  ): Promise<ResetRecord | null>;
  deleteReset(tweetId: string): Promise<boolean>;
  getSyncStatus(): Promise<SyncStatus>;
  updateSyncStatus(patch: UpdateSyncStatusPatch): Promise<SyncStatus>;
  appendSyncLog(input: AppendSyncLogInput): Promise<SyncLog>;
  listSyncLogs(limit?: number): Promise<SyncLog[]>;
}

function getDefaultTrackingStartIso(now: Date = new Date()): string {
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0),
  ).toISOString();
}

function createDefaultSyncStatus(now: Date = new Date()): SyncStatus {
  return {
    lastCheckedAt: null,
    lastSucceededAt: null,
    lastSeenTweetId: null,
    lastStatus: "ok",
    lastErrorMessage: null,
    trackingStartedAt: getDefaultTrackingStartIso(now),
  };
}

function clampLogsLimit(limit?: number): number {
  if (typeof limit !== "number" || !Number.isFinite(limit)) {
    return MAX_SYNC_LOGS;
  }
  return Math.max(1, Math.min(MAX_SYNC_LOGS, Math.floor(limit)));
}

function sortLogsDescending(logs: readonly SyncLog[]): SyncLog[] {
  return [...logs].sort((a, b) => {
    const diff = new Date(b.ranAt).getTime() - new Date(a.ranAt).getTime();
    if (diff !== 0) {
      return diff;
    }
    return b.id.localeCompare(a.id);
  });
}

function cloneSyncLog(log: SyncLog): SyncLog {
  return {
    ...log,
    evaluatedTweets: log.evaluatedTweets.map((tweet) => ({ ...tweet })),
    ...(log.failure && { failure: { ...log.failure } }),
    ...(log.warnings && { warnings: log.warnings.map((warning) => ({ ...warning })) }),
  };
}

function toIsoString(value: unknown, fallback: string): string {
  if (typeof value === "string" && value.trim()) {
    return value;
  }
  if (
    value &&
    typeof value === "object" &&
    "toDate" in value &&
    typeof (value as { toDate: () => Date }).toDate === "function"
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return fallback;
}

export class InMemoryResetRepository implements ResetRepository {
  readonly social = new SocialStore();
  private readonly resets = new Map<string, ResetRecord>();
  private syncStatus: SyncStatus;
  private syncLogs: SyncLog[] = [];

  constructor(initial?: {
    resets?: ResetRecord[];
    syncStatus?: Partial<SyncStatus>;
    syncLogs?: SyncLog[];
  }) {
    if (initial?.resets) {
      for (const item of initial.resets) {
        this.resets.set(item.tweetId, { ...item });
      }
    }
    this.syncStatus = {
      ...createDefaultSyncStatus(),
      ...initial?.syncStatus,
    };
    if (initial?.syncLogs) {
      this.syncLogs = sortLogsDescending(initial.syncLogs.map(cloneSyncLog)).slice(
        0,
        MAX_SYNC_LOGS,
      );
    }
  }

  async listResets(): Promise<ResetRecord[]> {
    return sortResetsDescending(Array.from(this.resets.values()));
  }

  async getReset(tweetId: string): Promise<ResetRecord | null> {
    const found = this.resets.get(tweetId);
    return found ? { ...found } : null;
  }

  async upsertReset(input: UpsertResetInput): Promise<ResetRecord> {
    const nowIso = new Date().toISOString();
    const existing = this.resets.get(input.tweetId);

    const record: ResetRecord = {
      tweetId: input.tweetId,
      tweetUrl: input.tweetUrl ?? buildCanonicalTweetUrl(input.tweetId),
      tweetText: input.tweetText,
      summary: input.summary ?? null,
      confidence: input.confidence ?? null,
      source: input.source,
      resetAt: input.resetAt,
      kind: normalizeResetKind(input.kind),
      plans: normalizeResetPlans(input.plans),
      createdAt: existing?.createdAt ?? nowIso,
      updatedAt: nowIso,
    };

    this.resets.set(record.tweetId, record);
    return { ...record, plans: [...(record.plans ?? [])] };
  }

  async updateReset(
    tweetId: string,
    patch: UpdateResetPatch,
  ): Promise<ResetRecord | null> {
    const existing = this.resets.get(tweetId);
    if (!existing) {
      return null;
    }

    const updated: ResetRecord = {
      ...existing,
      ...(patch.tweetText !== undefined ? { tweetText: patch.tweetText } : {}),
      ...(patch.summary !== undefined ? { summary: patch.summary } : {}),
      ...(patch.resetAt !== undefined ? { resetAt: patch.resetAt } : {}),
      ...(patch.kind !== undefined
        ? { kind: normalizeResetKind(patch.kind) }
        : { kind: normalizeResetKind(existing.kind) }),
      ...(patch.plans !== undefined
        ? { plans: normalizeResetPlans(patch.plans) }
        : { plans: normalizeResetPlans(existing.plans) }),
      updatedAt: new Date().toISOString(),
    };

    this.resets.set(tweetId, updated);
    return { ...updated, plans: [...(updated.plans ?? [])] };
  }

  async deleteReset(tweetId: string): Promise<boolean> {
    return this.resets.delete(tweetId);
  }

  async getSyncStatus(): Promise<SyncStatus> {
    return { ...this.syncStatus };
  }

  async updateSyncStatus(patch: UpdateSyncStatusPatch): Promise<SyncStatus> {
    this.syncStatus = {
      ...this.syncStatus,
      ...patch,
    };
    return { ...this.syncStatus };
  }

  async appendSyncLog(input: AppendSyncLogInput): Promise<SyncLog> {
    const log = cloneSyncLog({
      ...input,
      id: input.id ?? createSyncRunId(input.ranAt),
    });

    const otherLogs = this.syncLogs.filter((item) => item.id !== log.id);
    this.syncLogs = sortLogsDescending([log, ...otherLogs]).slice(0, MAX_SYNC_LOGS);

    return cloneSyncLog(log);
  }

  async listSyncLogs(limit?: number): Promise<SyncLog[]> {
    const safeLimit = clampLogsLimit(limit);
    return this.syncLogs.slice(0, safeLimit).map(cloneSyncLog);
  }
}

export class FirestoreResetRepository implements ResetRepository {
  readonly social: SocialStore;
  constructor(private readonly db: Firestore) {
    this.social = new SocialStore(db);
  }

  private mapResetDoc(
    docId: string,
    data: FirebaseFirestore.DocumentData,
  ): ResetRecord {
    const nowIso = new Date().toISOString();
    const tweetId = typeof data.tweetId === "string" ? data.tweetId : docId;

    return {
      tweetId,
      tweetUrl:
        typeof data.tweetUrl === "string"
          ? data.tweetUrl
          : buildCanonicalTweetUrl(tweetId),
      tweetText: typeof data.tweetText === "string" ? data.tweetText : "",
      summary: typeof data.summary === "string" ? data.summary : null,
      confidence: typeof data.confidence === "number" ? data.confidence : null,
      source: data.source === "manual" ? "manual" : "auto",
      resetAt: toIsoString(data.resetAt, nowIso),
      kind: normalizeResetKind(data.kind),
      plans: normalizeResetPlans(data.plans),
      createdAt: toIsoString(data.createdAt, nowIso),
      updatedAt: toIsoString(data.updatedAt, nowIso),
    };
  }

  async listResets(): Promise<ResetRecord[]> {
    const snapshot = await this.db
      .collection(COLLECTIONS.resets)
      .orderBy("resetAt", "desc")
      .get();

    const records = snapshot.docs.map((doc) =>
      this.mapResetDoc(doc.id, doc.data()),
    );
    return sortResetsDescending(records);
  }

  async getReset(tweetId: string): Promise<ResetRecord | null> {
    const doc = await this.db
      .collection(COLLECTIONS.resets)
      .doc(tweetId)
      .get();

    if (!doc.exists) {
      return null;
    }

    return this.mapResetDoc(doc.id, doc.data() ?? {});
  }

  async upsertReset(input: UpsertResetInput): Promise<ResetRecord> {
    const docRef = this.db.collection(COLLECTIONS.resets).doc(input.tweetId);
    return this.db.runTransaction(async (tx) => {
      const existing = await tx.get(docRef);
      const shouldQueue = input.notify === "requested" || (input.notify === "new" && !existing.exists);
      const jobRef = shouldQueue ? this.db.collection(PUSH_JOBS_COLLECTION).doc(input.tweetId) : null;
      const job = jobRef ? await tx.get(jobRef) : null;
      const now = Date.now();
      const nowIso = new Date(now).toISOString();
      const record: ResetRecord = {
        tweetId: input.tweetId,
        tweetUrl: input.tweetUrl ?? buildCanonicalTweetUrl(input.tweetId),
        tweetText: input.tweetText,
        summary: input.summary ?? null,
        confidence: input.confidence ?? null,
        source: input.source,
        resetAt: input.resetAt,
        kind: normalizeResetKind(input.kind),
        plans: normalizeResetPlans(input.plans),
        createdAt: toIsoString(existing.get("createdAt"), nowIso),
        updatedAt: nowIso,
      };
      tx.set(docRef, record);
      if (jobRef && !job?.exists) tx.create(jobRef, createPushJob(record, now));
      return record;
    });
  }

  async updateReset(
    tweetId: string,
    patch: UpdateResetPatch,
  ): Promise<ResetRecord | null> {
    const docRef = this.db.collection(COLLECTIONS.resets).doc(tweetId);
    const snap = await docRef.get();
    if (!snap.exists) {
      return null;
    }

    const existing = this.mapResetDoc(snap.id, snap.data() ?? {});
    const updated: ResetRecord = {
      ...existing,
      ...(patch.tweetText !== undefined ? { tweetText: patch.tweetText } : {}),
      ...(patch.summary !== undefined ? { summary: patch.summary } : {}),
      ...(patch.resetAt !== undefined ? { resetAt: patch.resetAt } : {}),
      ...(patch.kind !== undefined
        ? { kind: normalizeResetKind(patch.kind) }
        : {}),
      ...(patch.plans !== undefined
        ? { plans: normalizeResetPlans(patch.plans) }
        : {}),
      updatedAt: new Date().toISOString(),
    };

    await docRef.set(updated);
    return updated;
  }

  async deleteReset(tweetId: string): Promise<boolean> {
    const docRef = this.db.collection(COLLECTIONS.resets).doc(tweetId);
    const snap = await docRef.get();
    if (!snap.exists) {
      return false;
    }

    await docRef.delete();
    return true;
  }

  async getSyncStatus(): Promise<SyncStatus> {
    const docRef = this.db
      .collection(COLLECTIONS.syncStatus)
      .doc(SYNC_STATUS_DOC_ID);
    const snap = await docRef.get();
    const defaults = createDefaultSyncStatus();

    if (!snap.exists) {
      return defaults;
    }

    const data = snap.data() ?? {};
    return {
      lastCheckedAt:
        data.lastCheckedAt === null || data.lastCheckedAt === undefined
          ? null
          : toIsoString(data.lastCheckedAt, defaults.trackingStartedAt),
      lastSucceededAt:
        data.lastSucceededAt === null || data.lastSucceededAt === undefined
          ? null
          : toIsoString(data.lastSucceededAt, "") || null,
      lastSeenTweetId:
        typeof data.lastSeenTweetId === "string" ? data.lastSeenTweetId : null,
      lastStatus: data.lastStatus === "error" ? "error" : "ok",
      lastErrorMessage:
        typeof data.lastErrorMessage === "string"
          ? data.lastErrorMessage
          : null,
      trackingStartedAt: toIsoString(
        data.trackingStartedAt,
        defaults.trackingStartedAt,
      ),
    };
  }

  async updateSyncStatus(patch: UpdateSyncStatusPatch): Promise<SyncStatus> {
    const ref = this.db.collection(COLLECTIONS.syncStatus).doc(SYNC_STATUS_DOC_ID);
    await this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      tx.set(ref, snap.exists ? patch : { ...createDefaultSyncStatus(), ...patch }, { merge: true });
    });
    return this.getSyncStatus();
  }

  async appendSyncLog(input: AppendSyncLogInput): Promise<SyncLog> {
    const id = input.id ?? createSyncRunId(input.ranAt);
    const log: SyncLog = {
      ...input,
      id,
    };

    const collection = this.db.collection(COLLECTIONS.syncLogs);
    await collection.doc(id).set(log);

    try {
      const orderedSnap = await collection.orderBy("ranAt", "desc").get();
      if (orderedSnap.docs.length > MAX_SYNC_LOGS) {
        const batch = this.db.batch();
        for (const staleDoc of orderedSnap.docs.slice(MAX_SYNC_LOGS)) {
          batch.delete(staleDoc.ref);
        }
        await batch.commit();
      }
    } catch (error) {
      const warning = describeSyncError("prune_sync_logs", error);
      reportSyncIssue({ runId: id, trigger: log.trigger }, warning, { warning: true });
      return { ...log, warnings: [...(log.warnings ?? []), warning] };
    }

    return log;
  }

  async listSyncLogs(limit?: number): Promise<SyncLog[]> {
    const safeLimit = clampLogsLimit(limit);
    const snap = await this.db
      .collection(COLLECTIONS.syncLogs)
      .orderBy("ranAt", "desc")
      .limit(safeLimit)
      .get();

    const nowIso = new Date().toISOString();
    return snap.docs.map((doc) => {
      const data = doc.data();
      const failure = readStoredSyncIssue(data.failure);
      const warnings = Array.isArray(data.warnings)
        ? data.warnings.map(readStoredSyncIssue).filter((issue) => issue !== undefined)
        : [];
      const legacyStage = data.errorStage === "x_fetch" ||
        data.errorStage === "gemini" || data.errorStage === "db"
        ? data.errorStage
        : "none";

      return {
        id: typeof data.id === "string" ? data.id : doc.id,
        ranAt: toIsoString(data.ranAt, nowIso),
        trigger:
          data.trigger === "cron" ||
          data.trigger === "admin_live" ||
          data.trigger === "admin_dry_run"
            ? data.trigger
            : "cron",
        status: data.status === "error" ? "error" : "ok",
        fetchedCount:
          typeof data.fetchedCount === "number" ? data.fetchedCount : 0,
        savedCount: typeof data.savedCount === "number" ? data.savedCount : 0,
        skippedCount:
          typeof data.skippedCount === "number" ? data.skippedCount : 0,
        durationMs: typeof data.durationMs === "number" ? data.durationMs : 0,
        errorStage: failure?.stage ?? legacyStage,
        errorMessage: failure?.message ?? (
          typeof data.errorMessage === "string" ? data.errorMessage : null
        ),
        evaluatedTweets: Array.isArray(data.evaluatedTweets)
          ? (data.evaluatedTweets as EvaluatedTweetLog[])
          : [],
        ...(failure && { failure }),
        ...(warnings.length > 0 && { warnings }),
      };
    });
  }
}

let cachedFallbackRepository: InMemoryResetRepository | null = null;
let cachedFirestoreRepository: FirestoreResetRepository | null = null;

export function getResetRepository(): ResetRepository {
  if (isFirebaseAdminConfigured()) {
    if (!cachedFirestoreRepository) {
      cachedFirestoreRepository = new FirestoreResetRepository(
        getAdminFirestore(),
      );
    }
    return cachedFirestoreRepository;
  }

  if (!cachedFallbackRepository) {
    cachedFallbackRepository = new InMemoryResetRepository();
  }
  return cachedFallbackRepository;
}
