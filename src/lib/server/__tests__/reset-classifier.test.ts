import { afterEach, describe, expect, it, vi } from "vitest";
import { GeminiResetClassifier } from "../reset-classifier";

const { createInteraction } = vi.hoisted(() => ({ createInteraction: vi.fn() }));

vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    interactions = { create: createInteraction };
  },
}));

describe("Gemini classification diagnostics", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    createInteraction.mockReset();
  });

  it("reports quota exhaustion with the Gemini HTTP status", async () => {
    createInteraction.mockRejectedValueOnce({
      status: 429,
      error: { code: "quota_exceeded", message: "untrusted-provider-detail" },
    });
    const classifier = new GeminiResetClassifier({ apiKey: "gemini-test-only" });

    await expect(classifier.classify("Quota reset is live")).rejects.toMatchObject({
      code: "quota_exceeded",
      upstreamHttpStatus: 429,
      message: "Gemini API responded with HTTP 429",
    });
  });

  it.each(["", "invalid JSON", '{"is_reset":true,"confidence":"invalid"}'])(
    "reports an invalid classification output (%s)",
    async (output) => {
      createInteraction.mockResolvedValueOnce({ output_text: output });
      const classifier = new GeminiResetClassifier({ apiKey: "gemini-test-only" });

      await expect(classifier.classify("Quota reset is live")).rejects.toMatchObject({
        code: "invalid_response",
      });
    },
  );

  it("applies an outbound deadline and identifies a timeout", async () => {
    const controller = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
    createInteraction.mockImplementationOnce(async (_payload, options) => {
      expect(options.signal).toBe(controller.signal);
      controller.abort(new DOMException("Timed out", "TimeoutError"));
      throw controller.signal.reason;
    });
    const classifier = new GeminiResetClassifier({ apiKey: "gemini-test-only" });

    await expect(classifier.classify("Quota reset is live")).rejects.toMatchObject({ code: "timeout" });
    expect(timeout).toHaveBeenCalledWith(20_000);
  });
});
