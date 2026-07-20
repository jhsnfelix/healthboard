import { z } from "zod";

/**
 * Zod schemas for the WHOOP v2 API payloads we consume. We validate the fields
 * we actually normalize and `.passthrough()` the rest so unknown fields don't
 * break parsing (providers add fields over time). Scores are nullable because
 * WHOOP omits them while a record is PENDING_SCORE/UNSCORABLE.
 *
 * Assumption: WHOOP v2 returns event timestamps as UTC ISO strings plus a
 * `timezone_offset` like "-08:00". Verified against WHOOP developer docs; if a
 * field name drifts, only this file and the adapter change.
 */

export const whoopScoreState = z.enum([
  "SCORED",
  "PENDING_SCORE",
  "UNSCORABLE",
]);
export type WhoopScoreState = z.infer<typeof whoopScoreState>;

export const whoopTokenResponse = z.object({
  access_token: z.string(),
  refresh_token: z.string().nullish(),
  expires_in: z.number().nullish(),
  scope: z.string().nullish(),
  token_type: z.string().nullish(),
});
export type WhoopTokenResponse = z.infer<typeof whoopTokenResponse>;

const paginated = <T extends z.ZodTypeAny>(record: T) =>
  z.object({
    records: z.array(record).default([]),
    next_token: z.string().nullish(),
  });

// ---- Recovery ----
export const whoopRecoveryScore = z
  .object({
    user_calibrating: z.boolean().nullish(),
    recovery_score: z.number().nullish(),
    resting_heart_rate: z.number().nullish(),
    hrv_rmssd_milli: z.number().nullish(),
    spo2_percentage: z.number().nullish(),
    skin_temp_celsius: z.number().nullish(),
  })
  .passthrough();

export const whoopRecovery = z
  .object({
    cycle_id: z.union([z.number(), z.string()]),
    sleep_id: z.union([z.number(), z.string()]).nullish(),
    created_at: z.string().nullish(),
    updated_at: z.string().nullish(),
    score_state: whoopScoreState.nullish(),
    score: whoopRecoveryScore.nullish(),
  })
  .passthrough();
export const whoopRecoveryPage = paginated(whoopRecovery);
export type WhoopRecovery = z.infer<typeof whoopRecovery>;

// ---- Cycle ----
export const whoopCycleScore = z
  .object({
    strain: z.number().nullish(),
    kilojoule: z.number().nullish(),
    average_heart_rate: z.number().nullish(),
    max_heart_rate: z.number().nullish(),
  })
  .passthrough();

export const whoopCycle = z
  .object({
    id: z.union([z.number(), z.string()]),
    start: z.string(),
    end: z.string().nullish(),
    timezone_offset: z.string().nullish(),
    score_state: whoopScoreState.nullish(),
    score: whoopCycleScore.nullish(),
  })
  .passthrough();
export const whoopCyclePage = paginated(whoopCycle);
export type WhoopCycle = z.infer<typeof whoopCycle>;

// ---- Sleep ----
export const whoopSleepStageSummary = z
  .object({
    total_in_bed_time_milli: z.number().nullish(),
    total_awake_time_milli: z.number().nullish(),
    total_no_data_time_milli: z.number().nullish(),
    total_light_sleep_time_milli: z.number().nullish(),
    total_slow_wave_sleep_time_milli: z.number().nullish(),
    total_rem_sleep_time_milli: z.number().nullish(),
  })
  .passthrough();

export const whoopSleepScore = z
  .object({
    stage_summary: whoopSleepStageSummary.nullish(),
    respiratory_rate: z.number().nullish(),
    sleep_efficiency_percentage: z.number().nullish(),
    sleep_performance_percentage: z.number().nullish(),
  })
  .passthrough();

export const whoopSleep = z
  .object({
    id: z.union([z.number(), z.string()]),
    start: z.string(),
    end: z.string().nullish(),
    timezone_offset: z.string().nullish(),
    nap: z.boolean().nullish(),
    score_state: whoopScoreState.nullish(),
    score: whoopSleepScore.nullish(),
  })
  .passthrough();
export const whoopSleepPage = paginated(whoopSleep);
export type WhoopSleep = z.infer<typeof whoopSleep>;

// ---- Workout ----
export const whoopZoneDurations = z
  .object({
    zone_zero_milli: z.number().nullish(),
    zone_one_milli: z.number().nullish(),
    zone_two_milli: z.number().nullish(),
    zone_three_milli: z.number().nullish(),
    zone_four_milli: z.number().nullish(),
    zone_five_milli: z.number().nullish(),
  })
  .passthrough();

export const whoopWorkoutScore = z
  .object({
    strain: z.number().nullish(),
    average_heart_rate: z.number().nullish(),
    max_heart_rate: z.number().nullish(),
    kilojoule: z.number().nullish(),
    distance_meter: z.number().nullish(),
    zone_durations: whoopZoneDurations.nullish(),
  })
  .passthrough();

export const whoopWorkout = z
  .object({
    id: z.union([z.number(), z.string()]),
    start: z.string(),
    end: z.string().nullish(),
    timezone_offset: z.string().nullish(),
    sport_name: z.string().nullish(),
    sport_id: z.union([z.number(), z.string()]).nullish(),
    score_state: whoopScoreState.nullish(),
    score: whoopWorkoutScore.nullish(),
  })
  .passthrough();
export const whoopWorkoutPage = paginated(whoopWorkout);
export type WhoopWorkout = z.infer<typeof whoopWorkout>;
