import "server-only";
import { getServerDb } from "@/lib/db/server";
import { isSource, type Source } from "@/lib/normalized/types";
import type {
  ActivityRow,
  ConnectionStatus,
  DailySummaryRow,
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
