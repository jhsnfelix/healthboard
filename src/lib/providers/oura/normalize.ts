import type { Activity, DailySummary } from "@/lib/normalized/types";
import { clampScore, kcalToKj } from "@/lib/normalized/units";
import { parseTzOffsetMinutes } from "@/lib/normalized/units";
import type {
  OuraReadiness,
  OuraSleep,
  OuraSpo2,
  OuraWorkout,
} from "./schemas";

/**
 * Merge Oura's per-day records (readiness score + main sleep period + SpO2)
 * into one normalized summary. Oura has no "strain" concept, so that stays
 * null (never fabricated). Sleep durations are already in seconds.
 */
export function normalizeOuraDaily(input: {
  day: string;
  readiness?: OuraReadiness;
  sleep?: OuraSleep;
  spo2?: OuraSpo2;
}): DailySummary {
  const { day, readiness, sleep, spo2 } = input;
  const tzOffset = sleep?.bedtime_start
    ? parseTzOffsetMinutes(sleep.bedtime_start)
    : readiness?.timestamp
      ? parseTzOffsetMinutes(readiness.timestamp)
      : null;

  return {
    source: "oura",
    date: day,
    recoveryScore: clampScore(readiness?.score ?? null),
    hrvMs: sleep?.average_hrv ?? null,
    restingHr: sleep?.lowest_heart_rate ?? sleep?.average_heart_rate ?? null,
    sleepDurationSec: sleep?.total_sleep_duration ?? null,
    sleepStages: {
      lightSec: sleep?.light_sleep_duration ?? null,
      deepSec: sleep?.deep_sleep_duration ?? null,
      remSec: sleep?.rem_sleep_duration ?? null,
      awakeSec: sleep?.awake_time ?? null,
    },
    sleepEfficiencyPct: sleep?.efficiency ?? null,
    strain: null,
    respiratoryRate: sleep?.average_breath ?? null,
    spo2: spo2?.spo2_percentage?.average ?? null,
    skinTempC: null,
    tzOffsetMinutes: tzOffset,
    scorePending: false,
    rawPayload: { readiness, sleep, spo2 },
  };
}

export function normalizeOuraWorkout(w: OuraWorkout): Activity {
  const tzOffset = parseTzOffsetMinutes(w.start_datetime);
  const durationSec = w.end_datetime
    ? Math.round(
        (new Date(w.end_datetime).getTime() -
          new Date(w.start_datetime).getTime()) /
          1000,
      )
    : null;
  const kcal = w.calories ?? null;
  return {
    source: "oura",
    sourceId: w.id,
    sportType: w.activity ?? "workout",
    startTime: new Date(w.start_datetime).toISOString(),
    endTime: w.end_datetime ? new Date(w.end_datetime).toISOString() : null,
    durationSec,
    distanceM: w.distance ?? null,
    avgHr: null,
    maxHr: null,
    caloriesKcal: kcal,
    kilojoules: kcalToKj(kcal),
    strain: null,
    hrZones: null,
    tzOffsetMinutes: tzOffset,
    rawPayload: w,
  };
}
