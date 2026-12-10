import { toDateKeyInTimeZone } from "./datetime";
import { sortResetsDescending } from "./metrics";
import { resolveCellVisualKind } from "./reset-meta";
import type { Locale, ResetEvidence, ResetKind } from "./types";

export interface PocketDayCell {
  dateKey: string;
  weekdayShort: string;
  dayNumber: string;
  hasReset: boolean;
  visualKind: "none" | ResetKind;
  isBeforeTracking: boolean;
  isToday: boolean;
  resetCount: number;
  resets: ResetEvidence[];
}

export interface BuildRecentDaysStripOptions {
  resets: readonly ResetEvidence[];
  trackingStartedAt: string;
  timeZone: string;
  locale?: Locale;
  now?: Date;
  days?: number;
}

function parseDateKey(dateKey: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) {
    throw new RangeError(`Invalid dateKey: ${dateKey}`);
  }
  return new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0),
  );
}

function formatUtcDateKey(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const date = parseDateKey(dateKey);
  date.setUTCDate(date.getUTCDate() + deltaDays);
  return formatUtcDateKey(date);
}

function formatShortWeekday(dateKey: string, locale: Locale): string {
  const intlLocale = locale === "id" ? "id-ID" : "en-US";
  const raw = new Intl.DateTimeFormat(intlLocale, {
    timeZone: "UTC",
    weekday: "short",
  }).format(parseDateKey(dateKey));
  return raw.slice(0, 3);
}

export function buildRecentDaysStrip({
  resets,
  trackingStartedAt,
  timeZone,
  locale = "en",
  now = new Date(),
  days = 7,
}: BuildRecentDaysStripOptions): PocketDayCell[] {
  const safeDays = Math.max(1, Math.min(14, Math.floor(days)));
  const todayKey = toDateKeyInTimeZone(now, timeZone);
  const descendingResets = sortResetsDescending(resets);

  const resetsByDate = new Map<string, ResetEvidence[]>();
  let earliestResetKey: string | null = null;
  for (const record of descendingResets) {
    const key = toDateKeyInTimeZone(record.resetAt, timeZone);
    const list = resetsByDate.get(key);
    if (list) {
      list.push(record);
    } else {
      resetsByDate.set(key, [record]);
    }
    if (!earliestResetKey || key < earliestResetKey) {
      earliestResetKey = key;
    }
  }

  let trackingStartKey = toDateKeyInTimeZone(trackingStartedAt, timeZone);
  if (earliestResetKey && earliestResetKey < trackingStartKey) {
    trackingStartKey = earliestResetKey;
  }
  if (trackingStartKey > todayKey) {
    trackingStartKey = todayKey;
  }

  const startKey = addDaysToDateKey(todayKey, -(safeDays - 1));
  const result: PocketDayCell[] = [];

  for (let i = 0; i < safeDays; i += 1) {
    const dateKey = addDaysToDateKey(startKey, i);
    const dayResets = resetsByDate.get(dateKey) ?? [];
    result.push({
      dateKey,
      weekdayShort: formatShortWeekday(dateKey, locale),
      dayNumber: String(Number(dateKey.slice(8, 10))),
      hasReset: dayResets.length > 0,
      visualKind: resolveCellVisualKind(dayResets),
      isBeforeTracking: dateKey < trackingStartKey,
      isToday: dateKey === todayKey,
      resetCount: dayResets.length,
      resets: dayResets,
    });
  }

  return result;
}
