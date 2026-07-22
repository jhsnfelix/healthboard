import type {
  Activity,
  DailySummary,
  HrZoneDuration,
} from "@/lib/normalized/types";
import { clampScore, kjToKcal, msToSec } from "@/lib/normalized/units";
import { localDate, offsetStringToMinutes } from "@/lib/normalized/time";
import type {
  WhoopCycle,
  WhoopRecovery,
  WhoopScoreState,
  WhoopSleep,
  WhoopWorkout,
} from "./schemas";

function pending(state: WhoopScoreState | null | undefined): boolean {
  return state === "PENDING_SCORE" || state === "UNSCORABLE";
}

function zonesToHr(
  z:
    | {
        zone_zero_milli?: number | null;
        zone_one_milli?: number | null;
        zone_two_milli?: number | null;
        zone_three_milli?: number | null;
        zone_four_milli?: number | null;
        zone_five_milli?: number | null;
      }
    | null
    | undefined,
): HrZoneDuration[] | null {
  if (!z) return null;
  const milli = [
    z.zone_zero_milli,
    z.zone_one_milli,
    z.zone_two_milli,
    z.zone_three_milli,
    z.zone_four_milli,
    z.zone_five_milli,
  ];
  const zones: HrZoneDuration[] = [];
  milli.forEach((ms, zone) => {
    const sec = msToSec(ms);
    if (sec != null) zones.push({ zone, seconds: sec });
  });
  return zones.length ? zones : null;
}

/**
 * Assemble one WHOOP day from its cycle (strain) plus the linked recovery
 * (HRV/RHR/recovery) and sleep (stages) records. Any of the three may be
 * missing or pending; missing metrics stay null.
 *
 * Calendar day = wake day (sleep.end), matching how the WHOOP app labels
 * "today's recovery". Dating by cycle.start (sleep onset) collapses last
 * night's open cycle onto yesterday's row and drops today's score.
 */
export function normalizeWhoopDaily(
  cycle: WhoopCycle,
  recovery: WhoopRecovery | undefined,
  sleep: WhoopSleep | undefined,
): DailySummary {
  const tzOffset = offsetStringToMinutes(
    sleep?.timezone_offset ?? cycle.timezone_offset,
  );
  const stages = sleep?.score?.stage_summary ?? null;
  const rScore = recovery?.score ?? null;

  const anyPending =
    pending(cycle.score_state) ||
    pending(recovery?.score_state) ||
    pending(sleep?.score_state);

  // Prefer wake time; fall back to cycle start only when sleep hasn't ended yet.
  const dateAnchor = sleep?.end ?? cycle.start;

  return {
    source: "whoop",
    date: localDate(dateAnchor, tzOffset),
    recoveryScore: clampScore(rScore?.recovery_score ?? null),
    hrvMs: rScore?.hrv_rmssd_milli ?? null,
    restingHr: rScore?.resting_heart_rate ?? null,
    sleepDurationSec: sleepAsleepSec(stages),
    sleepStages: {
      lightSec: msToSec(stages?.total_light_sleep_time_milli),
      deepSec: msToSec(stages?.total_slow_wave_sleep_time_milli),
      remSec: msToSec(stages?.total_rem_sleep_time_milli),
      awakeSec: msToSec(stages?.total_awake_time_milli),
    },
    sleepEfficiencyPct: sleep?.score?.sleep_efficiency_percentage ?? null,
    strain: cycle.score?.strain ?? null,
    respiratoryRate: sleep?.score?.respiratory_rate ?? null,
    spo2: rScore?.spo2_percentage ?? null,
    skinTempC: rScore?.skin_temp_celsius ?? null,
    tzOffsetMinutes: tzOffset,
    scorePending: anyPending,
    rawPayload: { cycle, recovery, sleep },
  };
}

/** Asleep time = light + deep + REM (excludes awake). */
function sleepAsleepSec(
  stages:
    | {
        total_light_sleep_time_milli?: number | null;
        total_slow_wave_sleep_time_milli?: number | null;
        total_rem_sleep_time_milli?: number | null;
      }
    | null,
): number | null {
  if (!stages) return null;
  const parts = [
    stages.total_light_sleep_time_milli,
    stages.total_slow_wave_sleep_time_milli,
    stages.total_rem_sleep_time_milli,
  ].filter((v): v is number => typeof v === "number");
  if (parts.length === 0) return null;
  return msToSec(parts.reduce((a, b) => a + b, 0));
}

export function normalizeWhoopWorkout(w: WhoopWorkout): Activity {
  const tzOffset = offsetStringToMinutes(w.timezone_offset);
  const kj = w.score?.kilojoule ?? null;
  const zones = zonesToHr(w.score?.zone_durations);
  const durationSec = w.end
    ? Math.round((new Date(w.end).getTime() - new Date(w.start).getTime()) / 1000)
    : null;

  return {
    source: "whoop",
    sourceId: String(w.id),
    sportType: w.sport_name ?? (w.sport_id != null ? `sport_${w.sport_id}` : "workout"),
    startTime: new Date(w.start).toISOString(),
    endTime: w.end ? new Date(w.end).toISOString() : null,
    durationSec,
    distanceM: w.score?.distance_meter ?? null,
    avgHr: w.score?.average_heart_rate ?? null,
    maxHr: w.score?.max_heart_rate ?? null,
    caloriesKcal: kjToKcal(kj),
    kilojoules: kj,
    strain: w.score?.strain ?? null,
    hrZones: zones,
    tzOffsetMinutes: tzOffset,
    rawPayload: w,
  };
}
