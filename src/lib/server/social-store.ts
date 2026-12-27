import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { SocialUsage } from "@/lib/admin-api";
import type { FetchedTweet } from "./x-provider";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

function counters(day: string) {
  return { day, requests: 0, empty: 0, failed: 0, tweets: 0, duplicates: 0 };
}

interface State {
  checkedAt: number;
  owner: string;
  expires: number;
  pauseUntil: number;
  attempts: number[];
  pending: FetchedTweet[];
  sample: FetchedTweet[];
  cursor: string | null;
  today: ReturnType<typeof counters>;
  monthTweets: number;
}

function initial(): State {
  return {
    checkedAt: 0, owner: "", expires: 0, pauseUntil: 0, attempts: [], pending: [],
    sample: [], cursor: null, today: counters(""), monthTweets: 0,
  };
}

function rollDate(state: State, day: string) {
  if (state.today.day.slice(0, 7) !== day.slice(0, 7)) state.monthTweets = 0;
  if (state.today.day !== day) state.today = counters(day);
}

async function readBalance(): Promise<number | null> {
  const key = process.env.SOCIALDATA_API_KEY?.trim();
  if (!key) return null;
  try {
    const response = await fetch("https://api.socialdata.tools/user/balance", {
      headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(2500),
    });
    if (!response.ok) return null;
    const { balance_usd: value } = await response.json();
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

// This document is private. Never spread its contents into the public tracker.
export class SocialStore {
  private memory = initial();
  constructor(private readonly db?: Firestore) {}

  private async change<T>(apply: (state: State) => T): Promise<T> {
    if (!this.db) {
      const state = structuredClone(this.memory);
      const result = apply(state);
      this.memory = structuredClone(state);
      return result;
    }
    const ref = this.db.doc("sync_status/socialdata");
    return this.db.runTransaction(async (tx) => {
      const state = (await tx.get(ref)).data() as State | undefined ?? initial();
      const result = apply(state);
      tx.set(ref, state);
      return result;
    });
  }

  private async read() {
    if (!this.db) return structuredClone(this.memory);
    return (await this.db.doc("sync_status/socialdata").get()).data() as State | undefined ?? initial();
  }

  async sample() {
    return (await this.read()).sample;
  }

  async usage(now = new Date()): Promise<SocialUsage> {
    const [state, balance] = await Promise.all([this.read(), readBalance()]);
    rollDate(state, now.toISOString().slice(0, 10));
    const { requests, empty, failed, tweets, duplicates } = state.today;
    return {
      balance, requests, empty, failed, tweets, duplicates,
      monthTweets: state.monthTweets, pending: state.pending.length,
    };
  }

  reserve(owner: string, now: number, hasFallback = true) {
    return this.change((state) => {
      if (state.expires > now) return { skipped: "Sync already running." } as const;
      state.attempts = state.attempts.filter((time) => time > now - HOUR);
      const last = state.attempts.at(-1);
      // Allow a minute of scheduler jitter, but never a fourth attempt in an hour.
      const blocked = state.pauseUntil > now || state.attempts.length >= 3 ||
        (last !== undefined && now - last < 19 * MINUTE);
      // Drain pending work even when searches are paused. Bound the document
      // before requesting more posts during a prolonged classifier outage.
      if (state.pending.length && (blocked || JSON.stringify(state.pending).length > 150_000)) {
        state.owner = owner;
        state.expires = now + 2 * MINUTE;
        return { cursor: state.cursor, replay: state.pending, checkedAt: state.checkedAt } as const;
      }
      if (!state.cursor?.match(/^[1-9]\d*$/)) state.cursor = null;
      if (!hasFallback && !state.cursor) return { uninitialized: true } as const;
      if (state.pauseUntil > now) {
        return { skipped: "SocialData unavailable. Search paused for up to an hour.", paused: true } as const;
      }
      if (blocked) {
        return { skipped: "Search paused. Wait for the next scheduled check." } as const;
      }
      rollDate(state, new Date(now).toISOString().slice(0, 10));
      state.owner = owner;
      state.expires = now + 2 * MINUTE;
      state.attempts.push(now);
      state.today.requests++;
      return { cursor: state.cursor, checkedAt: now } as const;
    });
  }

  // Save the cursor and the work it covers in the same transaction.
  stage(owner: string, tweets: FetchedTweet[], cursor: string | null, raw: number, duplicates: number) {
    return this.change((state) => {
      if (state.owner !== owner) throw new Error("Sync lease lost");
      state.today.tweets += raw;
      state.monthTweets += raw;
      state.today.duplicates += duplicates;
      if (!raw) state.today.empty++;
      if (tweets.length) state.sample = tweets.slice(-3);
      state.pending = [...tweets, ...state.pending];
      state.checkedAt = state.attempts.at(-1) ?? 0;
      state.cursor = cursor;
      return state.pending;
    });
  }

  finish(owner: string, completed: string[], failedSearch: boolean, status?: number) {
    return this.change((state) => {
      if (state.owner !== owner) return;
      if (failedSearch) {
        state.today.failed++;
        const last = state.attempts.at(-1) ?? 0;
        if (status && [401, 402, 403, 429].includes(status)) state.pauseUntil = last + HOUR;
      }
      state.pending = state.pending.filter((tweet) => !completed.includes(tweet.tweetId));
      // A problematic post must not permanently block the rest of the queue.
      if (state.pending.length > 1) state.pending.push(state.pending.shift()!);
      state.owner = "";
      state.expires = 0;
    });
  }
}
