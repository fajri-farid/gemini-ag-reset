import { describe, expect, it } from "vitest";
import {
  formatResetKindLabel,
  formatResetPlanBadge,
  normalizeClassifierResetKind,
  normalizeResetKind,
  normalizeResetPlans,
  resolveCellVisualKind,
} from "../reset-meta";

describe("reset-meta helpers", () => {
  it("normalizes missing or unknown kinds safely to regular", () => {
    expect(normalizeResetKind(undefined)).toBe("regular");
    expect(normalizeResetKind(null)).toBe("regular");
    expect(normalizeResetKind("unknown")).toBe("regular");
    expect(normalizeResetKind("banked")).toBe("banked");
    expect(normalizeResetKind("both")).toBe("both");
  });

  it("normalizes classifier reset kind respecting isReset and none", () => {
    expect(normalizeClassifierResetKind("banked", false)).toBe("none");
    expect(normalizeClassifierResetKind("none", true)).toBe("none");
    expect(normalizeClassifierResetKind(undefined, true)).toBe("regular");
    expect(normalizeClassifierResetKind("both", true)).toBe("both");
  });

  it("normalizes, deduplicates, filters out free/paid/all, and orders target plans deterministically", () => {
    expect(normalizeResetPlans(undefined)).toEqual([]);
    expect(normalizeResetPlans(["all", "paid", "free", "Everyone"])).toEqual([]);
    expect(normalizeResetPlans(["Ultra", "pro", "PRO", "payg", "team"])).toEqual([
      "pro",
      "ultra",
      "payg",
      "team",
    ]);
    expect(normalizeResetPlans(["  ultra  ", "bad$plan!", "pro"])).toEqual([
      "pro",
      "ultra",
    ]);
  });

  it("formats bilingual plan badges cleanly and returns null for all plans", () => {
    expect(formatResetPlanBadge([], "en")).toBeNull();
    expect(formatResetPlanBadge(["ultra"], "en")).toBe("Ultra only");
    expect(formatResetPlanBadge(["ultra"], "id")).toBe("Khusus Ultra");
    expect(formatResetPlanBadge(["ultra", "pro"], "en")).toBe("Pro & Ultra");
    expect(formatResetPlanBadge(["pro", "ultra"], "id")).toBe("Pro & Ultra");
    expect(formatResetPlanBadge(["pro", "ultra", "payg"], "en")).toBe(
      "Pro · Ultra · PAYG",
    );
  });

  it("formats bilingual reset kind labels", () => {
    expect(formatResetKindLabel("regular", "en")).toBe("Regular");
    expect(formatResetKindLabel("regular", "id")).toBe("Reguler");
    expect(formatResetKindLabel("banked", "en")).toBe("Banked");
    expect(formatResetKindLabel("both", "en")).toBe("Regular + Banked");
    expect(formatResetKindLabel("both", "id")).toBe("Reguler + Banked");
  });

  it("resolves heatmap cell visual kind across regular, banked, hybrid, and same-day mixed resets", () => {
    expect(resolveCellVisualKind([])).toBe("none");
    expect(resolveCellVisualKind([{ kind: "regular" }])).toBe("regular");
    expect(resolveCellVisualKind([{ kind: "banked" }])).toBe("banked");
    expect(resolveCellVisualKind([{ kind: "both" }])).toBe("both");
    expect(
      resolveCellVisualKind([{ kind: "regular" }, { kind: "banked" }]),
    ).toBe("both");
  });
});
