import { describe, expect, it } from "vitest";
import { acwrFromDaily, groupLoad, sumComparableLoad } from "./load";

describe("groupLoad", () => {
  it("prefers session-RPE when an RPE is logged", () => {
    const load = groupLoad({ loadModel: "strength", durationSec: 3600, kilojoules: null, rpe: 8 });
    expect(load.unit).toBe("session-RPE");
    expect(load.value).toBe(8 * 60);
  });

  it("uses kilojoules for endurance without RPE", () => {
    const load = groupLoad({ loadModel: "endurance", durationSec: 3600, kilojoules: 900, rpe: null });
    expect(load.unit).toBe("kJ");
    expect(load.value).toBe(900);
  });

  it("falls back to minutes when no better signal exists", () => {
    const load = groupLoad({ loadModel: "skill_low_load", durationSec: 1800, kilojoules: null, rpe: null });
    expect(load.unit).toBe("min");
    expect(load.value).toBe(30);
  });

  it("returns null value when nothing is knowable", () => {
    const load = groupLoad({ loadModel: "intermittent", durationSec: null, kilojoules: null, rpe: null });
    expect(load.value).toBeNull();
  });
});

describe("sumComparableLoad", () => {
  it("sums same model/unit", () => {
    const result = sumComparableLoad([
      { model: "endurance", value: 500, unit: "kJ" },
      { model: "endurance", value: 300, unit: "kJ" },
    ]);
    expect(result?.total).toBe(800);
  });

  it("throws when asked to mix incompatible models", () => {
    expect(() =>
      sumComparableLoad([
        { model: "endurance", value: 500, unit: "kJ" },
        { model: "strength", value: 400, unit: "session-RPE" },
      ]),
    ).toThrow(/incompatible/);
  });

  it("returns null when no usable values", () => {
    expect(sumComparableLoad([{ model: "endurance", value: null, unit: null }])).toBeNull();
  });
});

describe("acwrFromDaily", () => {
  it("returns null without enough history", () => {
    const days = Array.from({ length: 10 }, (_, i) => ({ day: `2026-01-${i + 1}`, value: 100 }));
    expect(acwrFromDaily(days)).toBeNull();
  });

  it("computes ~1.0 for steady load over 28 days", () => {
    const days = Array.from({ length: 28 }, (_, i) => ({
      day: `2026-02-${String(i + 1).padStart(2, "0")}`,
      value: 100,
    }));
    const acwr = acwrFromDaily(days);
    expect(acwr).not.toBeNull();
    expect(acwr!).toBeCloseTo(1, 5);
  });
});
