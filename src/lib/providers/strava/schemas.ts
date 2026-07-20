import { z } from "zod";

/**
 * Zod schemas for Strava API v3. Strava issues SHORT-LIVED access tokens (~6h)
 * and ROTATES the refresh token on every refresh; `expires_at` is epoch
 * seconds. We consume summary activities only (no per-activity detail calls) to
 * stay within Strava's strict rate limits (100 req/15min, 1000/day).
 */

export const stravaTokenResponse = z.object({
  access_token: z.string(),
  refresh_token: z.string().nullish(),
  expires_at: z.number().nullish(), // epoch seconds
  expires_in: z.number().nullish(),
  token_type: z.string().nullish(),
  // Space-delimited list of scopes the athlete actually granted (may be a
  // subset of what we requested). Present on code exchange; persist it.
  scope: z.string().nullish(),
  athlete: z.object({ id: z.number() }).passthrough().nullish(),
});

export const stravaActivity = z
  .object({
    id: z.union([z.number(), z.string()]),
    name: z.string().nullish(),
    type: z.string().nullish(),
    sport_type: z.string().nullish(),
    start_date: z.string(),
    start_date_local: z.string().nullish(),
    utc_offset: z.number().nullish(),
    elapsed_time: z.number().nullish(),
    moving_time: z.number().nullish(),
    distance: z.number().nullish(),
    average_heartrate: z.number().nullish(),
    max_heartrate: z.number().nullish(),
    has_heartrate: z.boolean().nullish(),
    // `kilojoules` is present on summary activities for Rides only.
    kilojoules: z.number().nullish(),
    // `calories` is NOT part of SummaryActivity — it only appears on
    // DetailedActivity (single-activity GET). Kept optional here purely as a
    // defensive fallback; the summary-based sync never depends on it.
    calories: z.number().nullish(),
  })
  .passthrough();
export const stravaActivityList = z.array(stravaActivity);
export type StravaActivity = z.infer<typeof stravaActivity>;
