/**
 * Provider-agnostic normalized domain model.
 *
 * This is the single schema the UI trusts regardless of source. Adapters are
 * the ONLY code allowed to produce these shapes from raw provider payloads;
 * the UI never sees a provider's native response.
 *
 * Units are canonical: milliseconds for durations at rest is avoided in favor
 * of *seconds* for readability at the domain layer; distances in meters;
 * energy in kcal (kilojoules also retained where provided). All scores are
 * normalized to 0-100. Any metric a source doesn't provide is `null` — never
 * fabricated or interpolated.
 */

export const SOURCES = ["whoop", "oura", "strava", "withings"] as const;
export type Source = (typeof SOURCES)[number];

export function isSource(value: string): value is Source {
  return (SOURCES as readonly string[]).includes(value);
}

/** Human-facing metadata + accent color per source (accents only, per spec). */
export const SOURCE_META: Record<
  Source,
  { label: string; accent: string; short: string }
> = {
  whoop: { label: "WHOOP", accent: "#E5322D", short: "WH" },
  oura: { label: "Oura", accent: "#7C8AA0", short: "OU" },
  strava: { label: "Strava", accent: "#FC4C02", short: "ST" },
  withings: { label: "Withings", accent: "#00C2C7", short: "WI" },
};

export type ReadinessBand = "green" | "amber" | "red" | "unknown";

/**
 * Traffic-light semantics shared across sources so a WHOOP recovery and an
 * Oura readiness map to the same visual language. Thresholds follow common
 * convention (>=67 green, 34-66 amber, <34 red).
 */
export function readinessBand(score: number | null): ReadinessBand {
  if (score == null) return "unknown";
  if (score >= 67) return "green";
  if (score >= 34) return "amber";
  return "red";
}

/** Sleep stage breakdown in seconds; any stage may be missing. */
export interface SleepStages {
  lightSec: number | null;
  deepSec: number | null;
  remSec: number | null;
  awakeSec: number | null;
}

/**
 * One source's summary for one calendar day. Never merged/averaged across
 * sources — the store keeps one row per (source, date) and the UI shows them
 * side by side with source badges.
 */
export interface DailySummary {
  source: Source;
  /** Calendar date in the record's local timezone, ISO `YYYY-MM-DD`. */
  date: string;
  /** 0-100 normalized recovery/readiness score. */
  recoveryScore: number | null;
  hrvMs: number | null;
  restingHr: number | null;
  sleepDurationSec: number | null;
  sleepStages: SleepStages;
  sleepEfficiencyPct: number | null;
  /** Day strain/training load; scale differs per source, so keep source too. */
  strain: number | null;
  respiratoryRate: number | null;
  spo2: number | null;
  skinTempC: number | null;
  /** Minutes east of UTC for the local day, when known. */
  tzOffsetMinutes: number | null;
  /** Whether the provider score is still pending (e.g. WHOOP PENDING_SCORE). */
  scorePending: boolean;
  rawPayload: unknown;
}

export interface HrZoneDuration {
  zone: number;
  seconds: number;
}

/** One workout/activity from one source. */
export interface Activity {
  source: Source;
  /** Provider-native id, unique within that source. */
  sourceId: string;
  sportType: string;
  startTime: string; // ISO 8601 UTC
  endTime: string | null; // ISO 8601 UTC
  durationSec: number | null;
  distanceM: number | null;
  avgHr: number | null;
  maxHr: number | null;
  caloriesKcal: number | null;
  kilojoules: number | null;
  strain: number | null;
  hrZones: HrZoneDuration[] | null;
  tzOffsetMinutes: number | null;
  rawPayload: unknown;
}

/**
 * One body-composition snapshot from a smart scale / measurement device
 * (Withings). Distinct from DailySummary because it is event-timed (a weigh-in),
 * not a per-calendar-day rollup, and carries body metrics the daily model omits.
 * All masses are kilograms; ratios are percentages; any metric a device didn't
 * report is `null` — never derived or interpolated.
 */
export interface BodyMeasurement {
  source: Source;
  /** Provider-native measure-group id, unique within that source. */
  sourceId: string;
  /** Instant the measurement was taken, ISO 8601 UTC. */
  measuredAt: string;
  weightKg: number | null;
  /** Fat mass in kg. */
  fatMassKg: number | null;
  /** Fat-free (lean) mass in kg. */
  fatFreeMassKg: number | null;
  /** Body-fat percentage (0-100). */
  fatRatioPct: number | null;
  muscleMassKg: number | null;
  boneMassKg: number | null;
  hydrationKg: number | null;
  /** Visceral fat index (unitless, device-specific scale). */
  visceralFat: number | null;
  /** Basal metabolic rate in kcal/day. */
  bmrKcal: number | null;
  /** Metabolic age in years. */
  metabolicAge: number | null;
  heightM: number | null;
  pulseBpm: number | null;
  tzOffsetMinutes: number | null;
  rawPayload: unknown;
}

/** Datatypes a provider can sync; watermarks are tracked per (source, datatype). */
export const DATATYPES = ["daily", "activity", "body"] as const;
export type Datatype = (typeof DATATYPES)[number];
