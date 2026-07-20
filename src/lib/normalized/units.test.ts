import { describe, expect, it } from "vitest";
import {
  clampScore,
  fToC,
  kjToKcal,
  kcalToKj,
  msToSec,
  parseTzOffsetMinutes,
} from "./units";

describe("unit conversions", () => {
  it("converts kilojoules to kcal (÷4.184)", () => {
    expect(kjToKcal(4184)).toBeCloseTo(1000, 6);
    expect(kjToKcal(0)).toBe(0);
    expect(kjToKcal(null)).toBeNull();
  });

  it("round-trips kcal <-> kJ", () => {
    const kj = kcalToKj(500);
    expect(kj).toBeCloseTo(2092, 6);
    expect(kjToKcal(kj!)).toBeCloseTo(500, 6);
  });

  it("converts milliseconds to whole seconds", () => {
    expect(msToSec(1500)).toBe(2); // rounds
    expect(msToSec(0)).toBe(0);
    expect(msToSec(undefined)).toBeNull();
  });

  it("converts Fahrenheit to Celsius", () => {
    expect(fToC(98.6)).toBeCloseTo(37, 6);
    expect(fToC(32)).toBe(0);
  });

  it("clamps scores into 0-100", () => {
    expect(clampScore(120)).toBe(100);
    expect(clampScore(-5)).toBe(0);
    expect(clampScore(66.6)).toBe(67);
    expect(clampScore(null)).toBeNull();
  });

  it("parses timezone offsets", () => {
    expect(parseTzOffsetMinutes("2024-01-01T00:00:00Z")).toBe(0);
    expect(parseTzOffsetMinutes("2024-01-01T00:00:00-08:00")).toBe(-480);
    expect(parseTzOffsetMinutes("2024-01-01T00:00:00+05:30")).toBe(330);
    expect(parseTzOffsetMinutes("2024-01-01T00:00:00")).toBeNull();
  });
});
