import { MS_PER_HOUR } from "./datetime";
import { normalizeResetKind } from "./reset-meta";
import type { Locale, ResetKind } from "./types";

export const ANNOUNCEMENT_WINDOW_MS = 5 * MS_PER_HOUR;
export const BANKED_ANNOUNCEMENT_WINDOW_MS = 24 * MS_PER_HOUR;

export function getAnnouncementWindowMs(kind?: ResetKind): number {
  const normalized = normalizeResetKind(kind);
  return normalized === "banked" || normalized === "both"
    ? BANKED_ANNOUNCEMENT_WINDOW_MS
    : ANNOUNCEMENT_WINDOW_MS;
}

export function isFreshReset(
  resetAt: string,
  now: number,
  kind?: ResetKind,
): boolean {
  const age = now - Date.parse(resetAt);
  return age >= 0 && age < getAnnouncementWindowMs(kind);
}

export const ANNOUNCEMENT_PLATFORM = "Antigravity";

export const RESET_DESIGNS = [
  {
    id: "key",
    name: { en: "Gemini Blue Card", id: "Kartu Biru Gemini" },
    headline: {
      en: ["Gemini quota", "has been reset."],
      id: ["Kuota Gemini", "sudah di-reset."],
    },
    cta: { en: "Check your quota", id: "Cek kuota kamu" },
  },
] as const;

export type ResetDesign = (typeof RESET_DESIGNS)[number];

export interface AnnouncementCopy {
  headline: readonly [string, string];
  cta: string;
}

export function getAnnouncementCopy(
  kind: ResetKind | undefined,
  locale: Locale,
  design: ResetDesign = RESET_DESIGNS[0],
): AnnouncementCopy {
  const normalized = normalizeResetKind(kind);

  if (normalized === "banked") {
    return locale === "id"
      ? {
          headline: ["Banked reset", "baru saja hadir."],
          cta: "Cek bank kuota",
        }
      : {
          headline: ["Banked reset", "just dropped."],
          cta: "Check your bank",
        };
  }

  if (normalized === "both") {
    return locale === "id"
      ? {
          headline: ["Reset + banked", "sudah aktif."],
          cta: "Cek kuota kamu",
        }
      : {
          headline: ["Reset + banked", "is live now."],
          cta: "Check your quota",
        };
  }

  return {
    headline: design.headline[locale],
    cta: design.cta[locale],
  };
}
