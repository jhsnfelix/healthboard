import type { Activity } from "@/lib/normalized/types";
import { kcalToKj, kjToKcal } from "@/lib/normalized/units";
import type { StravaActivity } from "./schemas";

/**
 * Normalize a Strava summary activity. Strava has no recovery/sleep, so it only
 * ever produces activities (no daily summary). Distance is already in meters,
 * durations in seconds. Summary payloads carry `kilojoules` (Rides only) but
 * NOT `calories` (that field is DetailedActivity-only), so kcal is derived from
 * kJ here; `a.calories` is honored only as a defensive fallback if a detailed
 * payload is ever passed in. Both energy figures are stored when derivable.
 */
export function normalizeStravaActivity(a: StravaActivity): Activity {
  const durationSec = a.elapsed_time ?? a.moving_time ?? null;
  const start = new Date(a.start_date);
  const end =
    durationSec != null
      ? new Date(start.getTime() + durationSec * 1000).toISOString()
      : null;
  const kcal = a.calories ?? kjToKcal(a.kilojoules ?? null);
  const kj = a.kilojoules ?? kcalToKj(a.calories ?? null);

  return {
    source: "strava",
    sourceId: String(a.id),
    sportType: a.sport_type ?? a.type ?? "workout",
    startTime: start.toISOString(),
    endTime: end,
    durationSec,
    distanceM: a.distance ?? null,
    avgHr: a.average_heartrate ?? null,
    maxHr: a.max_heartrate ?? null,
    caloriesKcal: kcal,
    kilojoules: kj,
    strain: null,
    hrZones: null,
    tzOffsetMinutes: a.utc_offset != null ? Math.round(a.utc_offset / 60) : null,
    rawPayload: a,
  };
}
