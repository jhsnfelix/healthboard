import "server-only";
import { getAdminDb } from "@/lib/db/server";
import type { Db } from "@/lib/db/server";
import type {
  Activity,
  BodyMeasurement,
  DailySummary,
  Datatype,
  Source,
} from "@/lib/normalized/types";
import type {
  ActivityRow,
  BodyMeasurementRow,
  DailySummaryRow,
  SyncRunStatus,
} from "@/lib/db/types";

export interface UpsertCount {
  inserted: number;
  updated: number;
}

function dailyToRow(userId: string, d: DailySummary): Partial<DailySummaryRow> {
  return {
    user_id: userId,
    source: d.source,
    summary_date: d.date,
    recovery_score: d.recoveryScore,
    hrv_ms: d.hrvMs,
    resting_hr: d.restingHr,
    sleep_duration_sec: d.sleepDurationSec,
    sleep_light_sec: d.sleepStages.lightSec,
    sleep_deep_sec: d.sleepStages.deepSec,
    sleep_rem_sec: d.sleepStages.remSec,
    sleep_awake_sec: d.sleepStages.awakeSec,
    sleep_efficiency_pct: d.sleepEfficiencyPct,
    strain: d.strain,
    respiratory_rate: d.respiratoryRate,
    spo2: d.spo2,
    skin_temp_c: d.skinTempC,
    tz_offset_minutes: d.tzOffsetMinutes,
    score_pending: d.scorePending,
    raw_payload: d.rawPayload,
  };
}

function activityToRow(userId: string, a: Activity): Partial<ActivityRow> {
  return {
    user_id: userId,
    source: a.source,
    source_id: a.sourceId,
    sport_type: a.sportType,
    start_time: a.startTime,
    end_time: a.endTime,
    duration_sec: a.durationSec,
    distance_m: a.distanceM,
    avg_hr: a.avgHr,
    max_hr: a.maxHr,
    calories_kcal: a.caloriesKcal,
    kilojoules: a.kilojoules,
    strain: a.strain,
    hr_zones: a.hrZones,
    tz_offset_minutes: a.tzOffsetMinutes,
    raw_payload: a.rawPayload,
  };
}

/**
 * Collapse daily summaries that share a conflict key (source, date) down to a
 * single row. Providers like WHOOP key on "physiological cycles", and more than
 * one cycle can land on the same local calendar date — sending both to a single
 * Postgres upsert triggers "ON CONFLICT DO UPDATE command cannot affect row a
 * second time". We keep the richest record: a scored day beats a pending one,
 * then more populated metric fields win, then the later entry as a tie-break.
 */
function dedupeDailyByKey(rows: DailySummary[]): DailySummary[] {
  const completeness = (d: DailySummary): number => {
    let n = 0;
    for (const v of [
      d.recoveryScore,
      d.hrvMs,
      d.restingHr,
      d.sleepDurationSec,
      d.sleepEfficiencyPct,
      d.strain,
      d.respiratoryRate,
      d.spo2,
      d.skinTempC,
    ]) {
      if (v != null) n += 1;
    }
    return (d.scorePending ? 0 : 1000) + n;
  };

  const best = new Map<string, DailySummary>();
  for (const r of rows) {
    const key = `${r.source}|${r.date}`;
    const prev = best.get(key);
    if (!prev || completeness(r) >= completeness(prev)) best.set(key, r);
  }
  return [...best.values()];
}

/** Keep the last row per conflict key (source, source_id). */
function dedupeBySourceId(rows: Activity[]): Activity[] {
  const best = new Map<string, Activity>();
  for (const r of rows) best.set(`${r.source}|${r.sourceId}`, r);
  return [...best.values()];
}

/** Keep the last row per conflict key (source, source_id). */
function dedupeBodyBySourceId(rows: BodyMeasurement[]): BodyMeasurement[] {
  const best = new Map<string, BodyMeasurement>();
  for (const r of rows) best.set(`${r.source}|${r.sourceId}`, r);
  return [...best.values()];
}

function bodyToRow(
  userId: string,
  b: BodyMeasurement,
): Partial<BodyMeasurementRow> {
  return {
    user_id: userId,
    source: b.source,
    source_id: b.sourceId,
    measured_at: b.measuredAt,
    weight_kg: b.weightKg,
    fat_mass_kg: b.fatMassKg,
    fat_free_mass_kg: b.fatFreeMassKg,
    fat_ratio_pct: b.fatRatioPct,
    muscle_mass_kg: b.muscleMassKg,
    bone_mass_kg: b.boneMassKg,
    hydration_kg: b.hydrationKg,
    visceral_fat: b.visceralFat,
    bmr_kcal: b.bmrKcal,
    metabolic_age: b.metabolicAge,
    height_m: b.heightM,
    pulse_bpm: b.pulseBpm,
    tz_offset_minutes: b.tzOffsetMinutes,
    raw_payload: b.rawPayload,
  };
}

/**
 * Idempotent upsert of daily summaries on (user_id, source, summary_date).
 * Re-running with the same data is a no-op in row count; changed scores (e.g.
 * a WHOOP PENDING_SCORE that later resolves) update in place.
 */
export async function upsertDailySummaries(
  userId: string,
  inputRows: DailySummary[],
  db: Db = getAdminDb(),
): Promise<UpsertCount> {
  const rows = dedupeDailyByKey(inputRows);
  if (rows.length === 0) return { inserted: 0, updated: 0 };

  const bySource = groupBy(rows, (r) => r.source);
  let existing = 0;
  for (const [source, group] of bySource) {
    const dates = group.map((g) => g.date);
    const { data, error } = await db
      .from("daily_summary")
      .select("summary_date")
      .eq("user_id", userId)
      .eq("source", source)
      .in("summary_date", dates);
    if (error) throw new Error(`upsertDailySummaries(select): ${error.message}`);
    existing += data?.length ?? 0;
  }

  const { error } = await db
    .from("daily_summary")
    .upsert(
      rows.map((r) => dailyToRow(userId, r)),
      { onConflict: "user_id,source,summary_date" },
    );
  if (error) throw new Error(`upsertDailySummaries: ${error.message}`);

  return { inserted: rows.length - existing, updated: existing };
}

/** Idempotent upsert of activities on (user_id, source, source_id). */
export async function upsertActivities(
  userId: string,
  inputRows: Activity[],
  db: Db = getAdminDb(),
): Promise<UpsertCount> {
  const rows = dedupeBySourceId(inputRows);
  if (rows.length === 0) return { inserted: 0, updated: 0 };

  const bySource = groupBy(rows, (r) => r.source);
  let existing = 0;
  for (const [source, group] of bySource) {
    const ids = group.map((g) => g.sourceId);
    const { data, error } = await db
      .from("activity")
      .select("source_id")
      .eq("user_id", userId)
      .eq("source", source)
      .in("source_id", ids);
    if (error) throw new Error(`upsertActivities(select): ${error.message}`);
    existing += data?.length ?? 0;
  }

  const { error } = await db
    .from("activity")
    .upsert(
      rows.map((r) => activityToRow(userId, r)),
      { onConflict: "user_id,source,source_id" },
    );
  if (error) throw new Error(`upsertActivities: ${error.message}`);

  return { inserted: rows.length - existing, updated: existing };
}

/** Idempotent upsert of body measurements on (user_id, source, source_id). */
export async function upsertBodyMeasurements(
  userId: string,
  inputRows: BodyMeasurement[],
  db: Db = getAdminDb(),
): Promise<UpsertCount> {
  const rows = dedupeBodyBySourceId(inputRows);
  if (rows.length === 0) return { inserted: 0, updated: 0 };

  const bySource = groupBy(rows, (r) => r.source);
  let existing = 0;
  for (const [source, group] of bySource) {
    const ids = group.map((g) => g.sourceId);
    const { data, error } = await db
      .from("body_measurement")
      .select("source_id")
      .eq("user_id", userId)
      .eq("source", source)
      .in("source_id", ids);
    if (error) throw new Error(`upsertBodyMeasurements(select): ${error.message}`);
    existing += data?.length ?? 0;
  }

  const { error } = await db
    .from("body_measurement")
    .upsert(
      rows.map((r) => bodyToRow(userId, r)),
      { onConflict: "user_id,source,source_id" },
    );
  if (error) throw new Error(`upsertBodyMeasurements: ${error.message}`);

  return { inserted: rows.length - existing, updated: existing };
}

export async function getWatermark(
  userId: string,
  source: Source,
  datatype: Datatype,
  db: Db = getAdminDb(),
): Promise<string | null> {
  const { data, error } = await db
    .from("sync_state")
    .select("watermark")
    .eq("user_id", userId)
    .eq("source", source)
    .eq("datatype", datatype)
    .maybeSingle();
  if (error) throw new Error(`getWatermark: ${error.message}`);
  return data?.watermark ?? null;
}

export async function setSyncState(
  userId: string,
  source: Source,
  datatype: Datatype,
  patch: {
    watermark?: string | null;
    lastStatus: SyncRunStatus;
    lastMessage?: string | null;
  },
  db: Db = getAdminDb(),
): Promise<void> {
  const { error } = await db.from("sync_state").upsert(
    {
      user_id: userId,
      source,
      datatype,
      watermark: patch.watermark ?? null,
      last_sync_at: new Date().toISOString(),
      last_status: patch.lastStatus,
      last_message: patch.lastMessage ?? null,
    },
    { onConflict: "user_id,source,datatype" },
  );
  if (error) throw new Error(`setSyncState: ${error.message}`);
}

function groupBy<T, K>(items: T[], key: (t: T) => K): Map<K, T[]> {
  const map = new Map<K, T[]>();
  for (const item of items) {
    const k = key(item);
    const arr = map.get(k);
    if (arr) arr.push(item);
    else map.set(k, [item]);
  }
  return map;
}
