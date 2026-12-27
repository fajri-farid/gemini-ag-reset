import "server-only";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import {
  normalizeClassifierResetKind,
  normalizeResetPlans,
} from "@/lib/reset-meta";
import type { ClassifierResetKind } from "@/lib/types";
import { SyncProviderError, upstreamHttpError } from "./sync-diagnostics";

export const RESET_CONFIDENCE_THRESHOLD = 0.85;
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const GEMINI_TIMEOUT_MS = 20_000;

export interface ClassificationResult {
  isReset: boolean;
  kind?: ClassifierResetKind;
  plans?: string[];
  confidence: number;
  summary: string | null;
}

export interface ResetClassifier {
  classify(tweetText: string, budgetMs?: number): Promise<ClassificationResult>;
}

const ClassifierResponseSchema = z.object({
  is_reset: z.boolean(),
  reset_kind: z.enum(["none", "regular", "banked", "both"]).optional(),
  target_plans: z.array(z.string().trim().max(24)).max(5).optional(),
  confidence: z.number().min(0).max(1),
  summary: z.string().trim().max(240).nullable().optional(),
});

const CLASSIFIER_SYSTEM_PROMPT = `You classify tweets from @_mohansolo (Varun Mohan) to determine whether the tweet announces a Gemini / Antigravity usage quota reset or banked quota reset.

Rules:
- Return is_reset: true ONLY when the tweet announces an actual quota reset or banked reset drop that just happened or is going live now.
- Recognize both explicit announcements (e.g. "Resetting Gemini quota for all Antigravity users...", "We dropped +1 banked reset...") and casual/short/typo phrasing (e.g. "Rest will happen!", "Quota reset is live", "Enjoy the reset", "Banked reset live").
- Return is_reset: false (and reset_kind: "none", target_plans: []) for general product updates, unrelated commentary, memes, hiring posts, or vague replies without a reset announcement.
- Set reset_kind to:
  - "none": when is_reset is false.
  - "regular": standard immediate quota reset without banked quota mechanics.
  - "banked": banked quota reset / banked reset drop (quota reset stored/banked for users to claim or keep).
  - "both": a single tweet that announces BOTH an immediate regular quota reset and a banked reset / auto-bank rollover together.
- Set target_plans to an array of lowercase specific plan names ONLY when the tweet explicitly restricts the announcement to specific paid tier(s) (e.g. ["ultra"], ["pro"], ["pro", "ultra"], ["payg"], or another explicitly named tier).
  - If the announcement applies to everyone / all eligible users / does not restrict to a specific tier, return target_plans: [].
  - Never return "all", "paid", or "free" in target_plans — return [] instead.
- Provide a confidence score from 0.0 to 1.0.
- Provide summary as a concise single English sentence (max 160 chars) describing the announcement, or an empty string if not a reset.`;

export class GeminiResetClassifier implements ResetClassifier {
  private readonly apiKey: string;
  private readonly model: string;

  constructor(options?: { apiKey?: string; model?: string }) {
    this.apiKey = (options?.apiKey ?? process.env.GEMINI_API_KEY ?? "").trim();
    this.model = (
      options?.model ??
      process.env.GEMINI_MODEL ??
      DEFAULT_GEMINI_MODEL
    ).trim();
  }

  async classify(tweetText: string, budgetMs?: number): Promise<ClassificationResult> {
    if (!this.apiKey) {
      throw new SyncProviderError("missing_config", "GEMINI_API_KEY is not configured.");
    }
    if (!this.model) {
      throw new SyncProviderError("missing_config", "Gemini model is not configured.");
    }

    const trimmedTweet = tweetText.trim();
    if (!trimmedTweet) {
      return {
        isReset: false,
        kind: "none",
        plans: [],
        confidence: 0,
        summary: null,
      };
    }

    const ai = new GoogleGenAI({ apiKey: this.apiKey });
    const signal = AbortSignal.timeout(Math.min(budgetMs ?? GEMINI_TIMEOUT_MS, GEMINI_TIMEOUT_MS));
    const interaction = await ai.interactions.create({
      model: this.model,
      system_instruction: CLASSIFIER_SYSTEM_PROMPT,
      input: trimmedTweet,
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            is_reset: { type: "boolean" },
            reset_kind: {
              type: "string",
              enum: ["none", "regular", "banked", "both"],
            },
            target_plans: {
              type: "array",
              items: { type: "string" },
            },
            confidence: { type: "number" },
            summary: { type: "string" },
          },
          required: [
            "is_reset",
            "reset_kind",
            "target_plans",
            "confidence",
            "summary",
          ],
        },
      },
    }, { signal }).catch((error: unknown) => {
      if (signal.aborted || (error instanceof Error && error.name === "APIConnectionTimeoutError")) {
        throw new SyncProviderError("timeout", "Gemini request timed out.");
      }
      if (error && typeof error === "object" && "status" in error && typeof error.status === "number") {
        const body = "error" in error ? error.error : null;
        const code = body && typeof body === "object" && "code" in body ? body.code : undefined;
        throw upstreamHttpError("Gemini", error.status, code);
      }
      if (error instanceof Error && (error.name === "APIConnectionError" || error instanceof TypeError)) {
        throw new SyncProviderError("network_error", "Could not connect to Gemini.");
      }
      throw error;
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      throw new SyncProviderError("invalid_response", "Gemini returned an empty classification response.");
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      throw new SyncProviderError("invalid_response", "Gemini returned non-JSON classification output.");
    }

    const parsed = ClassifierResponseSchema.safeParse(parsedJson);
    if (!parsed.success) {
      throw new SyncProviderError("invalid_response", "Gemini classification did not match the expected schema.");
    }
    const validated = parsed.data;
    const kind = normalizeClassifierResetKind(
      validated.reset_kind,
      validated.is_reset,
    );
    const isReset = validated.is_reset && kind !== "none";
    const plans = isReset ? normalizeResetPlans(validated.target_plans) : [];
    const cleanSummary = validated.summary?.trim() || null;

    return {
      isReset,
      kind,
      plans,
      confidence: validated.confidence,
      summary: cleanSummary,
    };
  }
}

export function createDefaultResetClassifier(): ResetClassifier {
  return new GeminiResetClassifier();
}
