import { describe, expect, it } from "vitest";
import {
  computeAcwr,
  computeReadiness,
  ewma,
  laggedCorrelation,
  loadBalanceScore,
  pctVsBaseline,
  pearson,
  rollingBaseline,
} from "./metrics";

describe("rollingBaseline", () => {
  it("averages only prior values and suppresses until minSamples", () => {
    const vals = [10, 20, 30, 40, 50, 60];
    const base = rollingBaseline(vals, 30, 3);
    expect(base[0]).toBeNull();
    expect(base[1]).toBeNull();
    expect(base[2]).toBeNull(); // only 2 priors (<3)
    expect(base[3]).toBe(20); // mean(10,20,30)
    expect(base[4]).toBe(25); // mean(10,20,30,40)
  });

  it("skips nulls when building the baseline", () => {
    const base = rollingBaseline([5, null, 15, 25, null, 35], 30, 2);
    expect(base[3]).toBe(10); // mean(5,15)
  });
});

describe("ewma", () => {
  it("smooths and holds through nulls", () => {
    const out = ewma([null, 80, null, 82], 0.5);
    expect(out[0]).toBeNull();
    expect(out[1]).toBe(80);
    expect(out[2]).toBe(80); // held through the gap
    expect(out[3]).toBe(81); // 0.5*82 + 0.5*80
  });
});

describe("computeAcwr", () => {
  it("suppresses until enough history", () => {
    const loads = Array(10).fill(100);
    expect(computeAcwr(loads, 9).ratio).toBeNull();
  });

  it("computes 7d:28d ratio and flags a spike", () => {
    const loads = [...Array(28).fill(100), 300, 300, 300, 300, 300, 300, 300];
    const i = loads.length - 1;
    const { acute, chronic, ratio } = computeAcwr(loads, i);
    expect(acute).toBe(300);
    expect(chronic).toBeGreaterThan(100);
    expect(ratio!).toBeGreaterThan(1.5); // clear overreach
  });
});

describe("loadBalanceScore", () => {
  it("rewards the sweet spot and penalizes extremes", () => {
    expect(loadBalanceScore(1.0)).toBe(100);
    expect(loadBalanceScore(null)).toBeNull();
    expect(loadBalanceScore(2.0)!).toBeLessThan(100);
    expect(loadBalanceScore(0.3)!).toBeLessThan(100);
  });
});

describe("computeReadiness", () => {
  it("tracks recovery when load is balanced and no flags", () => {
    const score = computeReadiness({
      recovery: 80,
      hrv: null,
      hrvBaseline: null,
      rhr: null,
      rhrBaseline: null,
      acwr: 1.0,
      bodyPenalty: 0,
    });
    expect(score).toBeGreaterThanOrEqual(80); // load(100)+body(100) pull it up
  });

  it("drops when overreaching and body flags fire", () => {
    const score = computeReadiness({
      recovery: 40,
      hrv: null,
      hrvBaseline: null,
      rhr: null,
      rhrBaseline: null,
      acwr: 2.2,
      bodyPenalty: 30,
    });
    expect(score!).toBeLessThan(60);
  });

  it("degrades gracefully with no recovery source", () => {
    const score = computeReadiness({
      recovery: null,
      hrv: 90,
      hrvBaseline: 70,
      rhr: 50,
      rhrBaseline: 52,
      acwr: null,
      bodyPenalty: 0,
    });
    expect(score).not.toBeNull();
    expect(score!).toBeGreaterThan(50); // HRV above baseline, RHR below
  });
});

describe("pearson / laggedCorrelation", () => {
  it("finds a perfect positive correlation", () => {
    expect(pearson([1, 2, 3], [2, 4, 6])).toBeCloseTo(1, 5);
  });

  it("correlates load with lagged HRV change", () => {
    // Rising load followed by a drop in HRV the next day.
    const loads = [10, 90, 20, 95, 15, 88];
    const hrv = [70, 68, 60, 71, 58, 70];
    const { r, n } = laggedCorrelation(loads, hrv, 1);
    expect(n).toBe(5);
    expect(r).not.toBeNull();
  });
});

describe("pctVsBaseline", () => {
  it("returns signed percent deviation", () => {
    expect(pctVsBaseline(110, 100)).toBeCloseTo(10);
    expect(pctVsBaseline(90, 100)).toBeCloseTo(-10);
    expect(pctVsBaseline(100, null)).toBeNull();
  });
});
