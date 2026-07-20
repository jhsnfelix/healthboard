import { describe, expect, it } from "vitest";
import { ouraReadiness, ouraSleep, ouraSpo2, ouraWorkout } from "./schemas";
import { normalizeOuraDaily, normalizeOuraWorkout } from "./normalize";

describe("normalizeOuraDaily", () => {
  it("merges readiness + sleep + spo2 keyed by local day", () => {
    const d = normalizeOuraDaily({
      day: "2024-03-10",
      readiness: ouraReadiness.parse({
        id: "r1",
        day: "2024-03-10",
        score: 72,
        timestamp: "2024-03-10T06:30:00+01:00",
      }),
      sleep: ouraSleep.parse({
        id: "s1",
        day: "2024-03-10",
        bedtime_start: "2024-03-09T23:00:00+01:00",
        total_sleep_duration: 27000,
        light_sleep_duration: 14400,
        deep_sleep_duration: 5400,
        rem_sleep_duration: 7200,
        awake_time: 1800,
        efficiency: 90,
        average_hrv: 78,
        lowest_heart_rate: 49,
        average_breath: 13.9,
      }),
      spo2: ouraSpo2.parse({
        id: "sp1",
        day: "2024-03-10",
        spo2_percentage: { average: 96.4 },
      }),
    });
    expect(d.source).toBe("oura");
    expect(d.date).toBe("2024-03-10");
    expect(d.recoveryScore).toBe(72);
    expect(d.hrvMs).toBe(78);
    expect(d.restingHr).toBe(49);
    expect(d.sleepDurationSec).toBe(27000);
    expect(d.respiratoryRate).toBe(13.9);
    expect(d.spo2).toBe(96.4);
    expect(d.tzOffsetMinutes).toBe(60);
    // Oura has no strain
    expect(d.strain).toBeNull();
  });
});

describe("normalizeOuraWorkout", () => {
  it("normalizes a workout with kcal and distance in meters", () => {
    const a = normalizeOuraWorkout(
      ouraWorkout.parse({
        id: "w1",
        activity: "cycling",
        start_datetime: "2024-03-10T17:00:00-08:00",
        end_datetime: "2024-03-10T18:00:00-08:00",
        calories: 500,
        distance: 15000,
      }),
    );
    expect(a.source).toBe("oura");
    expect(a.sportType).toBe("cycling");
    expect(a.durationSec).toBe(3600);
    expect(a.distanceM).toBe(15000);
    expect(a.caloriesKcal).toBe(500);
    expect(a.kilojoules).toBeCloseTo(2092, 3);
    expect(a.tzOffsetMinutes).toBe(-480);
  });
});
