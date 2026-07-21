import { describe, expect, it } from "vitest";
import { withingsMeasureGroup } from "./schemas";
import { normalizeWithingsBody } from "./normalize";

describe("normalizeWithingsBody", () => {
  it("applies value*10^unit scaling and maps measure types", () => {
    const b = normalizeWithingsBody(
      withingsMeasureGroup.parse({
        grpid: 4837, // number in, string out
        attrib: 0,
        date: 1594245600, // 2020-07-08T22:00:00Z
        category: 1,
        deviceid: "dev1",
        measures: [
          { value: 74850, type: 1, unit: -3 }, // weight 74.85 kg
          { value: 2145, type: 6, unit: -2 }, // fat ratio 21.45 %
          { value: 16058, type: 8, unit: -3 }, // fat mass 16.058 kg
          { value: 58792, type: 5, unit: -3 }, // fat-free mass 58.792 kg
          { value: 55810, type: 76, unit: -3 }, // muscle 55.81 kg
          { value: 3120, type: 88, unit: -3 }, // bone 3.12 kg
          { value: 43050, type: 77, unit: -3 }, // hydration 43.05 kg
          { value: 9, type: 170, unit: 0 }, // visceral fat 9
          { value: 1680, type: 226, unit: 0 }, // BMR 1680 kcal
          { value: 31, type: 227, unit: 0 }, // metabolic age 31
        ],
      }),
    );

    expect(b.source).toBe("withings");
    expect(b.sourceId).toBe("4837");
    expect(b.measuredAt).toBe("2020-07-08T22:00:00.000Z");
    expect(b.weightKg).toBe(74.85);
    expect(b.fatRatioPct).toBe(21.45);
    expect(b.fatMassKg).toBe(16.058);
    expect(b.fatFreeMassKg).toBe(58.792);
    expect(b.muscleMassKg).toBe(55.81);
    expect(b.boneMassKg).toBe(3.12);
    expect(b.hydrationKg).toBe(43.05);
    expect(b.visceralFat).toBe(9);
    expect(b.bmrKcal).toBe(1680);
    expect(b.metabolicAge).toBe(31);
  });

  it("leaves metrics a basic scale omits as null (never fabricated)", () => {
    const b = normalizeWithingsBody(
      withingsMeasureGroup.parse({
        grpid: "10",
        date: 1700000000,
        measures: [{ value: 8010, type: 1, unit: -2 }], // 80.1 kg only
      }),
    );
    expect(b.weightKg).toBe(80.1);
    expect(b.fatRatioPct).toBeNull();
    expect(b.muscleMassKg).toBeNull();
    expect(b.boneMassKg).toBeNull();
    expect(b.bmrKcal).toBeNull();
    expect(b.pulseBpm).toBeNull();
  });
});
