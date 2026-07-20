import "server-only";
import { getAdminDb } from "@/lib/db/server";
import type { Db } from "@/lib/db/server";
import type {
  Activity,
  DailySummary,
  Datatype,
  Source,
} from "@/lib/normalized/types";
import type {
  ActivityRow,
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
 * Idempotent upsert of daily summaries on (user_id, source, summary_date).
 * Re-running with the same data is a no-op in row count; changed scores (e.g.
 * a WHOOP PENDING_SCORE that later resolves) update in place.
 */
export async function upsertDailySummaries(
  userId: string,
  rows: DailySummary[],
  db: Db = getAdminDb(),
): Promise<UpsertCount> {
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
  rows: Activity[],
  db: Db = getAdminDb(),
): Promise<UpsertCount> {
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
