import "server-only";
import { getServerDb } from "@/lib/db/server";
import { isSource, type Source } from "@/lib/normalized/types";
import type {
  ActivityRow,
  BodyMeasurementRow,
  ConnectionStatus,
  DailySummaryRow,
  DerivedDailyRow,
} from "@/lib/db/types";

/**
 * Read-only queries for the dashboard. Everything here reads from the
 * normalized store through the RLS-scoped server client — NEVER a provider API
 * — so first paint is fast and offline-safe (spec: "reads only from the
 * normalized store").
 */

export interface ConnectionView {
  source: Source;
  status: ConnectionStatus;
  lastSyncAt: string | null;
  scope: string | null;
  lastError: string | null;
}

export async function getConnections(): Promise<ConnectionView[]> {
  const db = await getServerDb();
  const { data, error } = await db
    .from("provider_connection")
    .select("source, status, last_sync_at, scope, last_error");
  if (error) throw new Error(error.message);
  return (data ?? [])
    .filter((r) => isSource(r.source))
    .map((r) => ({
      source: r.source as Source,
      status: r.status,
      lastSyncAt: r.last_sync_at,
      scope: r.scope,
      lastError: r.last_error,
    }));
}

/** Most recent calendar date that has any summary, for the "today" card. */
export async function getLatestSummaryDate(): Promise<string | null> {
  const db = await getServerDb();
  const { data, error } = await db
    .from("daily_summary")
    .select("summary_date")
    .order("summary_date", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data?.summary_date ?? null;
}

export async function getSummariesForDate(
  date: string,
): Promise<DailySummaryRow[]> {
  const db = await getServerDb();
  const { data, error } = await db
    .from("daily_summary")
    .select("*")
    .eq("summary_date", date);
  if (error) throw new Error(error.message);
  return data ?? [];
}

export interface RecentDay {
  date: string;
  sources: Source[];
  bestRecovery: number | null;
}

/** Compact list of recent days for the history rail. */
export async function getRecentDays(limit = 30): Promise<RecentDay[]> {
  const db = await getServerDb();
  const { data, error } = await db
    .from("daily_summary")
    .select("summary_date, source, recovery_score")
    .order("summary_date", { ascending: false })
    .limit(limit * 3);
  if (error) throw new Error(error.message);

  const byDate = new Map<string, RecentDay>();
  for (const r of data ?? []) {
    if (!isSource(r.source)) continue;
    const day = byDate.get(r.summary_date) ?? {
      date: r.summary_date,
      sources: [],
      bestRecovery: null,
    };
    day.sources.push(r.source as Source);
    if (
      r.recovery_score != null &&
      (day.bestRecovery == null || r.recovery_score > day.bestRecovery)
    ) {
      day.bestRecovery = r.recovery_score;
    }
    byDate.set(r.summary_date, day);
  }
  return [...byDate.values()].slice(0, limit);
}

/** Activity feed (deduplicated: hides non-primary duplicates by default). */
export async function getRecentActivities(
  limit = 50,
  includeDuplicates = false,
): Promise<ActivityRow[]> {
  const db = await getServerDb();
  let q = db
    .from("activity")
    .select("*")
    .order("start_time", { ascending: false })
    .limit(limit);
  if (!includeDuplicates) q = q.eq("is_duplicate", false);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function getActivitiesForDate(
  date: string,
): Promise<ActivityRow[]> {
  const db = await getServerDb();
  // start/end of the local date as a coarse UTC window (±1 day handles offsets).
  const start = new Date(`${date}T00:00:00Z`);
  const from = new Date(start.getTime() - 86_400_000).toISOString();
  const to = new Date(start.getTime() + 2 * 86_400_000).toISOString();
  const { data, error } = await db
    .from("activity")
    .select("*")
    .gte("start_time", from)
    .lt("start_time", to)
    .order("start_time", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).filter((a) => {
    // Keep only rows whose local date matches, using stored offset.
    const localMs =
      new Date(a.start_time).getTime() + (a.tz_offset_minutes ?? 0) * 60_000;
    return new Date(localMs).toISOString().slice(0, 10) === date;
  });
}

/**
 * Latest body-composition snapshot plus the one before it, so the UI can show a
 * delta (e.g. weight change) without a second round-trip. Both may be null when
 * no Withings data has synced yet.
 */
export interface BodySnapshot {
  latest: BodyMeasurementRow | null;
  previous: BodyMeasurementRow | null;
}

export async function getBodySnapshot(): Promise<BodySnapshot> {
  const db = await getServerDb();
  // Withings splits a single weigh-in into multiple same-timestamp measure
  // groups (e.g. a body-composition group plus a pulse-only group). Anchor on
  // rows that actually carry weight so the card never lands on the pulse group.
  const { data, error } = await db
    .from("body_measurement")
    .select("*")
    .not("weight_kg", "is", null)
    .order("measured_at", { ascending: false })
    .limit(2);
  if (error) throw new Error(error.message);
  const rows = data ?? [];
  return { latest: rows[0] ?? null, previous: rows[1] ?? null };
}

export interface BodyTrendPoint {
  date: string;
  weightKg: number | null;
  fatRatioPct: number | null;
  muscleMassKg: number | null;
  muscleRatioPct: number | null;
  fatMassKg: number | null;
  visceralFat: number | null;
  bmi: number | null;
}

/**
 * Body-composition series over N days for the composition trend panel. One
 * point per measurement (weigh-ins are sparse, so we don't bucket by day here —
 * the panel does its own period averaging). Muscle % is taken from the device
 * when present, else derived from muscle mass; BMI carries the last known
 * height forward since scales report height only occasionally.
 */
export async function getBodyTrendSeries(
  days = 180,
): Promise<BodyTrendPoint[]> {
  const db = await getServerDb();
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const { data, error } = await db
    .from("body_measurement")
    .select(
      "measured_at, weight_kg, fat_ratio_pct, muscle_mass_kg, muscle_ratio_pct, fat_mass_kg, visceral_fat, height_m",
    )
    .not("weight_kg", "is", null) // skip same-timestamp pulse-only groups
    .gte("measured_at", since)
    .order("measured_at", { ascending: true });
  if (error) throw new Error(error.message);

  let lastHeightM: number | null = null;
  return (data ?? []).map((r) => {
    if (r.height_m != null && r.height_m > 0) lastHeightM = r.height_m;
    const muscleRatioPct =
      r.muscle_ratio_pct ??
      (r.muscle_mass_kg != null && r.weight_kg != null && r.weight_kg > 0
        ? (r.muscle_mass_kg / r.weight_kg) * 100
        : null);
    const bmi =
      r.weight_kg != null && lastHeightM != null && lastHeightM > 0
        ? r.weight_kg / (lastHeightM * lastHeightM)
        : null;
    return {
      date: r.measured_at,
      weightKg: r.weight_kg,
      fatRatioPct: r.fat_ratio_pct,
      muscleMassKg: r.muscle_mass_kg,
      muscleRatioPct,
      fatMassKg: r.fat_mass_kg,
      visceralFat: r.visceral_fat,
      bmi,
    };
  });
}

export interface CircumferencePoint {
  date: string;
  waistCm: number | null;
  chestCm: number | null;
  hipsCm: number | null;
  neckCm: number | null;
  leftArmCm: number | null;
  rightArmCm: number | null;
  leftThighCm: number | null;
  rightThighCm: number | null;
}

/** Tape-measurement series over N days for the composition trend panel. */
export async function getCircumferenceSeries(
  days = 180,
): Promise<CircumferencePoint[]> {
  const db = await getServerDb();
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const { data, error } = await db
    .from("body_circumference")
    .select(
      "measured_at, waist_cm, chest_cm, hips_cm, neck_cm, left_arm_cm, right_arm_cm, left_thigh_cm, right_thigh_cm",
    )
    .gte("measured_at", since)
    .order("measured_at", { ascending: true });
  if (error) {
    // Table not migrated yet — degrade to an empty series like derived reads do.
    if (/body_circumference|schema cache/i.test(error.message)) return [];
    throw new Error(error.message);
  }
  return (data ?? []).map((r) => ({
    date: r.measured_at,
    waistCm: r.waist_cm,
    chestCm: r.chest_cm,
    hipsCm: r.hips_cm,
    neckCm: r.neck_cm,
    leftArmCm: r.left_arm_cm,
    rightArmCm: r.right_arm_cm,
    leftThighCm: r.left_thigh_cm,
    rightThighCm: r.right_thigh_cm,
  }));
}

/**
 * The briefing row: prefer the most recent day that has a synthesized headline
 * (set by computeDerived on the latest day with signal). Fall back to the
 * latest day that carries recovery so the UI stays live even if headline
 * assignment lagged a sync.
 */
export async function getDerivedBriefing(): Promise<DerivedDailyRow | null> {
  const db = await getServerDb();
  const withHeadline = await db
    .from("derived_daily")
    .select("*")
    .not("headline", "is", null)
    .order("day", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (withHeadline.error) {
    if (isMissingDerived(withHeadline.error.message)) return null;
    throw new Error(withHeadline.error.message);
  }
  if (withHeadline.data) return withHeadline.data;

  const withRecovery = await db
    .from("derived_daily")
    .select("*")
    .not("recovery", "is", null)
    .order("day", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (withRecovery.error) {
    if (isMissingDerived(withRecovery.error.message)) return null;
    throw new Error(withRecovery.error.message);
  }
  return withRecovery.data ?? null;
}

/** True when the derived_daily table hasn't been created/cached yet. */
function isMissingDerived(message: string): boolean {
  return /derived_daily|schema cache/i.test(message);
}

export interface DerivedSeriesPoint {
  date: string;
  trainingLoad: number | null;
  recovery: number | null;
  hrv: number | null;
  weightEwma: number | null;
  bodyFatEwma: number | null;
}

/** Aligned derived series for the load-vs-recovery and body-trend charts. */
export async function getDerivedSeries(
  days = 90,
): Promise<DerivedSeriesPoint[]> {
  const db = await getServerDb();
  const since = new Date(Date.now() - days * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const { data, error } = await db
    .from("derived_daily")
    .select("day, training_load, recovery, hrv_ms, weight_ewma, body_fat_ewma")
    .gte("day", since)
    .order("day", { ascending: true });
  if (error) {
    if (isMissingDerived(error.message)) return [];
    throw new Error(error.message);
  }
  return (data ?? []).map((r) => ({
    date: r.day,
    trainingLoad: r.training_load,
    recovery: r.recovery,
    hrv: r.hrv_ms,
    weightEwma: r.weight_ewma,
    bodyFatEwma: r.body_fat_ewma,
  }));
}

export interface PromptContext {
  promptId: string;
  activityGroupId: string;
  kind: "feel" | "one_or_two";
  question: string;
  createdAt: string;
  sportType: string | null;
  sportFamily: string | null;
  startTime: string;
  tzOffsetMinutes: number | null;
  durationSec: number | null;
  distanceM: number | null;
  avgHr: number | null;
  sources: Source[];
  merged: boolean;
}

/**
 * Read-only context for a proactive prompt, used by the Log-session sheet's
 * activity card (sport, duration, stats, merged-source badge). Returns null when
 * the prompt/group is missing or the coach tables haven't been migrated yet —
 * never throws so the dashboard stays resilient.
 */
export async function getPromptContext(
  promptId: string,
): Promise<PromptContext | null> {
  const db = await getServerDb();
  try {
    const prompt = await db
      .from("coach_prompt")
      .select("id, kind, question, created_at, activity_group_id")
      .eq("id", promptId)
      .maybeSingle();
    if (prompt.error || !prompt.data) return null;

    const group = await db
      .from("activity_group")
      .select(
        "sport_type, sport_family, start_time, primary_activity_id, member_ids, source_count",
      )
      .eq("id", prompt.data.activity_group_id)
      .maybeSingle();
    if (group.error || !group.data) return null;

    const memberIds: string[] = group.data.member_ids ?? [];
    const acts = await db
      .from("activity")
      .select("id, source, duration_sec, distance_m, avg_hr, tz_offset_minutes")
      .in("id", memberIds.length > 0 ? memberIds : [group.data.primary_activity_id]);
    const rows = acts.data ?? [];
    const primary =
      rows.find((r) => r.id === group.data!.primary_activity_id) ?? rows[0] ?? null;
    const sources = [
      ...new Set(rows.map((r) => r.source).filter(isSource)),
    ] as Source[];

    return {
      promptId: prompt.data.id,
      activityGroupId: prompt.data.activity_group_id,
      kind: prompt.data.kind,
      question: prompt.data.question,
      createdAt: prompt.data.created_at,
      sportType: group.data.sport_type,
      sportFamily: group.data.sport_family,
      startTime: group.data.start_time,
      tzOffsetMinutes: primary?.tz_offset_minutes ?? null,
      durationSec: primary?.duration_sec ?? null,
      distanceM: primary?.distance_m ?? null,
      avgHr: primary?.avg_hr ?? null,
      sources,
      merged: (group.data.source_count ?? sources.length) > 1,
    };
  } catch {
    return null;
  }
}

export interface TrendPoint {
  date: string;
  source: Source;
  recovery: number | null;
  hrv: number | null;
  rhr: number | null;
  sleepHours: number | null;
  strain: number | null;
}

/** Per-source daily series over N days for trend charts (gaps stay gaps). */
export async function getTrendSeries(days = 30): Promise<TrendPoint[]> {
  const db = await getServerDb();
  const since = new Date(Date.now() - days * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const { data, error } = await db
    .from("daily_summary")
    .select(
      "summary_date, source, recovery_score, hrv_ms, resting_hr, sleep_duration_sec, strain",
    )
    .gte("summary_date", since)
    .order("summary_date", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? [])
    .filter((r) => isSource(r.source))
    .map((r) => ({
      date: r.summary_date,
      source: r.source as Source,
      recovery: r.recovery_score,
      hrv: r.hrv_ms,
      rhr: r.resting_hr,
      sleepHours:
        r.sleep_duration_sec != null ? r.sleep_duration_sec / 3600 : null,
      strain: r.strain,
    }));
}
