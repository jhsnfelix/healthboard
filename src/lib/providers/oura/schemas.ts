import { z } from "zod";

/**
 * Zod schemas for Oura API v2 payloads. Oura's daily endpoints are keyed by a
 * local `day` (YYYY-MM-DD), which we use directly as the calendar date. Fields
 * we don't normalize are passed through.
 */

export const ouraTokenResponse = z.object({
  access_token: z.string(),
  refresh_token: z.string().nullish(),
  expires_in: z.number().nullish(),
  scope: z.string().nullish(),
  token_type: z.string().nullish(),
});

const page = <T extends z.ZodTypeAny>(item: T) =>
  z.object({
    data: z.array(item).default([]),
    next_token: z.string().nullish(),
  });

export const ouraReadiness = z
  .object({
    id: z.string(),
    day: z.string(),
    score: z.number().nullish(),
    temperature_deviation: z.number().nullish(),
    timestamp: z.string().nullish(),
  })
  .passthrough();
export const ouraReadinessPage = page(ouraReadiness);
export type OuraReadiness = z.infer<typeof ouraReadiness>;

export const ouraSleep = z
  .object({
    id: z.string(),
    day: z.string(),
    bedtime_start: z.string().nullish(),
    bedtime_end: z.string().nullish(),
    type: z.string().nullish(),
    total_sleep_duration: z.number().nullish(),
    light_sleep_duration: z.number().nullish(),
    deep_sleep_duration: z.number().nullish(),
    rem_sleep_duration: z.number().nullish(),
    awake_time: z.number().nullish(),
    efficiency: z.number().nullish(),
    average_hrv: z.number().nullish(),
    lowest_heart_rate: z.number().nullish(),
    average_heart_rate: z.number().nullish(),
    average_breath: z.number().nullish(),
  })
  .passthrough();
export const ouraSleepPage = page(ouraSleep);
export type OuraSleep = z.infer<typeof ouraSleep>;

export const ouraSpo2 = z
  .object({
    id: z.string(),
    day: z.string(),
    spo2_percentage: z
      .object({ average: z.number().nullish() })
      .passthrough()
      .nullish(),
  })
  .passthrough();
export const ouraSpo2Page = page(ouraSpo2);
export type OuraSpo2 = z.infer<typeof ouraSpo2>;

export const ouraWorkout = z
  .object({
    id: z.string(),
    activity: z.string().nullish(),
    day: z.string().nullish(),
    start_datetime: z.string(),
    end_datetime: z.string().nullish(),
    calories: z.number().nullish(),
    distance: z.number().nullish(),
    intensity: z.string().nullish(),
  })
  .passthrough();
export const ouraWorkoutPage = page(ouraWorkout);
export type OuraWorkout = z.infer<typeof ouraWorkout>;
