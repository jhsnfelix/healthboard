import { describe, expect, it } from "vitest";
import { whoopCycle, whoopRecovery, whoopSleep, whoopWorkout } from "./schemas";
import { normalizeWhoopDaily, normalizeWhoopWorkout } from "./normalize";

const cycle = whoopCycle.parse({
  id: 93845,
  start: "2024-03-10T08:00:00.000Z",
  end: "2024-03-11T08:00:00.000Z",
  timezone_offset: "-08:00",
  score_state: "SCORED",
  score: { strain: 14.2, kilojoule: 8368, average_heart_rate: 74 },
});

const recovery = whoopRecovery.parse({
  cycle_id: 93845,
  sleep_id: "af7c8e2a-0000-0000-0000-000000000000",
  score_state: "SCORED",
  score: {
    recovery_score: 66,
    resting_heart_rate: 52,
    hrv_rmssd_milli: 89.3,
    spo2_percentage: 95.5,
    skin_temp_celsius: 33.7,
  },
});

const sleep = whoopSleep.parse({
  id: "af7c8e2a-0000-0000-0000-000000000000",
  start: "2024-03-10T06:00:00.000Z",
  end: "2024-03-10T14:00:00.000Z",
  timezone_offset: "-08:00",
  score_state: "SCORED",
  score: {
    stage_summary: {
      total_in_bed_time_milli: 28800000,
      total_awake_time_milli: 1800000,
      total_light_sleep_time_milli: 14400000,
      total_slow_wave_sleep_time_milli: 5400000,
      total_rem_sleep_time_milli: 7200000,
    },
    respiratory_rate: 14.6,
    sleep_efficiency_percentage: 91.2,
  },
});

describe("normalizeWhoopDaily", () => {
  it("assembles cycle + recovery + sleep into one normalized day", () => {
    const d = normalizeWhoopDaily(cycle, recovery, sleep);
    expect(d.source).toBe("whoop");
    // Wake (sleep.end) 14:00Z at -08:00 => 06:00 local on 2024-03-10
    expect(d.date).toBe("2024-03-10");
    expect(d.recoveryScore).toBe(66);
    expect(d.hrvMs).toBe(89.3);
    expect(d.restingHr).toBe(52);
    expect(d.strain).toBe(14.2);
    expect(d.spo2).toBe(95.5);
    expect(d.skinTempC).toBe(33.7);
    expect(d.respiratoryRate).toBe(14.6);
    // asleep = light+deep+rem = 14400+5400+7200 s = 27000 s
    expect(d.sleepDurationSec).toBe(27000);
    expect(d.sleepStages.deepSec).toBe(5400);
    expect(d.sleepStages.awakeSec).toBe(1800);
    expect(d.scorePending).toBe(false);
  });

  it("dates the day by wake (sleep.end), not sleep onset", () => {
    // Fell asleep late evening Jul 21 local (+02), woke morning Jul 22.
    const lateCycle = whoopCycle.parse({
      id: 99,
      start: "2026-07-21T21:33:05.000Z", // 23:33 local Jul 21
      timezone_offset: "+02:00",
      score_state: "PENDING_SCORE",
      score: null,
    });
    const lateSleep = whoopSleep.parse({
      id: "sleep-99",
      start: "2026-07-21T21:33:05.000Z",
      end: "2026-07-22T05:10:00.000Z", // 07:10 local Jul 22
      timezone_offset: "+02:00",
      score_state: "SCORED",
      score: {
        stage_summary: {
          total_light_sleep_time_milli: 10000000,
          total_slow_wave_sleep_time_milli: 4000000,
          total_rem_sleep_time_milli: 5000000,
          total_awake_time_milli: 1000000,
        },
      },
    });
    const lateRecovery = whoopRecovery.parse({
      cycle_id: 99,
      sleep_id: "sleep-99",
      score_state: "SCORED",
      score: { recovery_score: 88, resting_heart_rate: 48, hrv_rmssd_milli: 95 },
    });
    const d = normalizeWhoopDaily(lateCycle, lateRecovery, lateSleep);
    expect(d.date).toBe("2026-07-22");
    expect(d.recoveryScore).toBe(88);
  });

  it("marks scorePending and nulls missing metrics when PENDING_SCORE", () => {
    const pendingCycle = whoopCycle.parse({
      id: 1,
      start: "2024-03-12T09:00:00.000Z",
      timezone_offset: "+00:00",
      score_state: "PENDING_SCORE",
      score: null,
    });
    const d = normalizeWhoopDaily(pendingCycle, undefined, undefined);
    expect(d.scorePending).toBe(true);
    expect(d.recoveryScore).toBeNull();
    expect(d.strain).toBeNull();
    expect(d.sleepDurationSec).toBeNull();
  });
});

describe("normalizeWhoopWorkout", () => {
  it("normalizes a workout with kJ->kcal and HR zones", () => {
    const w = whoopWorkout.parse({
      id: "ecfc6a15-4661-442f-a9a4-f160dd7afae8",
      start: "2024-03-10T17:00:00.000Z",
      end: "2024-03-10T18:00:00.000Z",
      timezone_offset: "-08:00",
      sport_name: "running",
      score_state: "SCORED",
      score: {
        strain: 10.5,
        average_heart_rate: 140,
        max_heart_rate: 175,
        kilojoule: 2092,
        distance_meter: 8046.7,
        zone_durations: {
          zone_zero_milli: 0,
          zone_one_milli: 600000,
          zone_two_milli: 1800000,
          zone_three_milli: 900000,
          zone_four_milli: 300000,
          zone_five_milli: 0,
        },
      },
    });
    const a = normalizeWhoopWorkout(w);
    expect(a.sourceId).toBe("ecfc6a15-4661-442f-a9a4-f160dd7afae8");
    expect(a.sportType).toBe("running");
    expect(a.durationSec).toBe(3600);
    expect(a.distanceM).toBeCloseTo(8046.7, 3);
    expect(a.caloriesKcal).toBeCloseTo(500, 3);
    expect(a.kilojoules).toBe(2092);
    expect(a.hrZones).toEqual([
      { zone: 0, seconds: 0 },
      { zone: 1, seconds: 600 },
      { zone: 2, seconds: 1800 },
      { zone: 3, seconds: 900 },
      { zone: 4, seconds: 300 },
      { zone: 5, seconds: 0 },
    ]);
  });
});
