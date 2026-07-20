/**
 * Pure unit-conversion helpers used at the adapter boundary so the normalized
 * store only ever holds canonical units. Kept tiny and side-effect free so
 * they're trivially testable (see spec: unit-conversion tests).
 */

/** 1 kcal = 4.184 kJ. */
export const KJ_PER_KCAL = 4.184;

export function kjToKcal(kj: number | null | undefined): number | null {
  if (kj == null || Number.isNaN(kj)) return null;
  return kj / KJ_PER_KCAL;
}

export function kcalToKj(kcal: number | null | undefined): number | null {
  if (kcal == null || Number.isNaN(kcal)) return null;
  return kcal * KJ_PER_KCAL;
}

export function msToSec(ms: number | null | undefined): number | null {
  if (ms == null || Number.isNaN(ms)) return null;
  return Math.round(ms / 1000);
}

export function minutesToSec(min: number | null | undefined): number | null {
  if (min == null || Number.isNaN(min)) return null;
  return Math.round(min * 60);
}

export function kmToMeters(km: number | null | undefined): number | null {
  if (km == null || Number.isNaN(km)) return null;
  return km * 1000;
}

/** Fahrenheit → Celsius, for sources that report skin temp in °F. */
export function fToC(f: number | null | undefined): number | null {
  if (f == null || Number.isNaN(f)) return null;
  return (f - 32) / 1.8;
}

/** Clamp a raw 0-100-ish score into a valid normalized band, or null. */
export function clampScore(
  score: number | null | undefined,
): number | null {
  if (score == null || Number.isNaN(score)) return null;
  return Math.max(0, Math.min(100, Math.round(score)));
}

/** Parse an ISO timestamp's UTC-offset (in minutes east of UTC), if present. */
export function parseTzOffsetMinutes(iso: string): number | null {
  const m = iso.match(/([+-])(\d{2}):?(\d{2})$/);
  if (!m) return iso.endsWith("Z") ? 0 : null;
  const sign = m[1] === "-" ? -1 : 1;
  const hours = Number(m[2]);
  const mins = Number(m[3]);
  return sign * (hours * 60 + mins);
}
