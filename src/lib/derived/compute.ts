import "server-only";
import { getAdminDb } from "@/lib/db/server";
import type { Db } from "@/lib/db/server";
import { kcalToKj } from "@/lib/normalized/units";
import type {
  DerivedDailyRow,
  DerivedFlag,
  DerivedInsight,
} from "@/lib/db/types";
import {
  computeAcwr,
  computeReadiness,
  ewma,
  laggedCorrelation,
  pctVsBaseline,
  rollingBaseline,
} from "./metrics";
import { composeNarrative } from "./narrative";

/**
 * The cross-source compute layer. Runs AFTER each sync (never on the render
 * path): it reads the normalized store, aligns every source onto a shared daily
 * timeline, and writes one derived_daily row per day. This is where three
 * independent feeds become one connected picture — readiness blends WHOOP
 * recovery with Strava's acute:chronic load and body-signal flags; baselines and
 * EWMA turn raw numbers into "vs. your normal".
 */

const HISTORY_DAYS = 120;
const HRV_BASELINE_WINDOW = 60;
const RHR_BASELINE_WINDOW = 60;
const RECOVERY_BASELINE_WINDOW = 30;
const SLEEP_BASELINE_WINDOW = 30;
const WEIGHT_EWMA_ALPHA = 0.15;
const FAT_EWMA_ALPHA = 0.2;
const TREND_WINDOW = 30;
const LAG_MIN_SAMPLES = 21;
const CORR_MIN_ABS_R = 0.3;
// Fallback load for energy-less activities: ~30 kJ per moving minute.
const KJ_PER_MINUTE = 30;

type Round = (v: number | null | undefined, digits?: number) => number | null;
const round: Round = (v, digits = 2) =>
  v == null || Number.isNaN(v) ? null : Number(v.toFixed(digits));

/** Read a parallel-series value at `i` as `number | null` (never undefined). */
function at(arr: (number | null)[], i: number): number | null {
  return arr[i] ?? null;
}

function dateList(end: Date, days: number): string[] {
  const out: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(end.getTime() - i * 86_400_000);
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

/** Local calendar date of an instant given a stored UTC-offset (minutes). */
function localDay(iso: string, offsetMin: number | null): string {
  return new Date(new Date(iso).getTime() + (offsetMin ?? 0) * 60_000)
    .toISOString()
    .slice(0, 10);
}

interface DailyAgg {
  recovery: number | null;
  hrv: number | null;
  rhr: number | null;
  sleepHours: number | null;
  strain: number | null;
}

/** Recompute and persist derived_daily for one user. Safe to run repeatedly. */
export async function computeDerived(
  userId: string,
  db: Db = getAdminDb(),
): Promise<{ days: number }> {
  const end = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z");
  const days = dateList(end, HISTORY_DAYS);
  const since = days[0]!;
  const index = new Map(days.map((d, i) => [d, i]));

  const [summaries, activities, bodies] = await Promise.all([
    fetchSummaries(db, userId, since),
    fetchActivities(db, userId, since),
    fetchBodies(db, userId, since),
  ]);

  const agg = aggregateDaily(summaries, days, index);
  const recovery = agg.map((a) => a.recovery);
  const hrv = agg.map((a) => a.hrv);
  const rhr = agg.map((a) => a.rhr);
  const sleep = agg.map((a) => a.sleepHours);
  const strain = agg.map((a) => a.strain);

  const loads = new Array(days.length).fill(0) as number[];
  for (const act of activities) {
    if (act.source !== "strava") continue;
    const day = localDay(act.start_time, act.tz_offset_minutes);
    const i = index.get(day);
    if (i == null) continue;
    loads[i] = (loads[i] ?? 0) + activityLoad(act);
  }

  const { weight, fat } = bodySeries(bodies, days, index);
  const weightEwma = ewma(weight, WEIGHT_EWMA_ALPHA);
  const fatEwma = ewma(fat, FAT_EWMA_ALPHA);

  const hrvBaseline = rollingBaseline(hrv, HRV_BASELINE_WINDOW);
  const rhrBaseline = rollingBaseline(rhr, RHR_BASELINE_WINDOW);
  const recoveryBaseline = rollingBaseline(recovery, RECOVERY_BASELINE_WINDOW);
  const sleepBaseline = rollingBaseline(sleep, SLEEP_BASELINE_WINDOW);

  const acwr = days.map((_, i) => computeAcwr(loads, i));
  const acwrAt = (i: number) =>
    acwr[i] ?? { acute: null, chronic: null, ratio: null };

  const bodyPenalty = days.map((_, i) =>
    computeBodyPenalty(at(rhr, i), at(rhrBaseline, i), at(hrv, i), at(hrvBaseline, i)),
  );

  const readiness = days.map((_, i) =>
    computeReadiness({
      recovery: at(recovery, i),
      hrv: at(hrv, i),
      hrvBaseline: at(hrvBaseline, i),
      rhr: at(rhr, i),
      rhrBaseline: at(rhrBaseline, i),
      acwr: acwrAt(i).ratio,
      bodyPenalty: bodyPenalty[i] ?? 0,
    }),
  );

  // The briefing focuses on the most recent day that actually has signal.
  const briefingIdx = lastSignalIndex(days, { recovery, hrv, weight, loads });

  const flags =
    briefingIdx >= 0
      ? detectFlags({
          i: briefingIdx,
          hrv,
          hrvBaseline,
          rhr,
          rhrBaseline,
          acwr,
          readiness,
        })
      : [];

  const insights = detectInsights(loads, hrv);

  const narrative =
    briefingIdx >= 0
      ? composeNarrative({
          readiness: at(readiness, briefingIdx),
          recovery: at(recovery, briefingIdx),
          hrvPct: pctVsBaseline(at(hrv, briefingIdx), at(hrvBaseline, briefingIdx)),
          acwr: acwrAt(briefingIdx).ratio,
          weightDeltaKg: trendDelta(weightEwma, briefingIdx, TREND_WINDOW),
          bodyFatDeltaPct: trendDelta(fatEwma, briefingIdx, TREND_WINDOW),
          hasWhoop: recovery.some((v) => v != null),
          hasStrava: loads.some((v) => v > 0),
          hasWithings: weight.some((v) => v != null),
          flags,
        })
      : null;

  const rows: Partial<DerivedDailyRow>[] = days.map((day, i) => ({
    user_id: userId,
    day,
    readiness: readiness[i],
    readiness_sentence: i === briefingIdx ? (narrative?.sentence ?? null) : null,
    headline: i === briefingIdx ? (narrative?.headline ?? null) : null,
    recovery: round(recovery[i]),
    recovery_baseline: round(recoveryBaseline[i]),
    hrv_ms: round(hrv[i]),
    hrv_baseline: round(hrvBaseline[i]),
    rhr: round(rhr[i]),
    rhr_baseline: round(rhrBaseline[i]),
    sleep_hours: round(sleep[i]),
    sleep_baseline: round(sleepBaseline[i]),
    strain: round(strain[i]),
    training_load: round(loads[i], 0),
    load_acute: round(acwrAt(i).acute, 0),
    load_chronic: round(acwrAt(i).chronic, 0),
    acwr: round(acwrAt(i).ratio, 2),
    weight_kg: round(weight[i], 2),
    weight_ewma: round(weightEwma[i], 2),
    body_fat_pct: round(fat[i], 2),
    body_fat_ewma: round(fatEwma[i], 2),
    flags: i === briefingIdx ? flags : [],
    insights: i === briefingIdx ? insights : [],
  }));

  const { error } = await db
    .from("derived_daily")
    .upsert(rows, { onConflict: "user_id,day" });
  if (error) throw new Error(`computeDerived: ${error.message}`);

  return { days: rows.length };
}

// --- data access -----------------------------------------------------------

type SummaryLite = {
  source: string;
  summary_date: string;
  recovery_score: number | null;
  hrv_ms: number | null;
  resting_hr: number | null;
  sleep_duration_sec: number | null;
  strain: number | null;
};

async function fetchSummaries(
  db: Db,
  userId: string,
  since: string,
): Promise<SummaryLite[]> {
  const { data, error } = await db
    .from("daily_summary")
    .select(
      "source, summary_date, recovery_score, hrv_ms, resting_hr, sleep_duration_sec, strain",
    )
    .eq("user_id", userId)
    .gte("summary_date", since);
  if (error) throw new Error(`computeDerived(summaries): ${error.message}`);
  return data ?? [];
}

type ActivityLite = {
  source: string;
  start_time: string;
  tz_offset_minutes: number | null;
  duration_sec: number | null;
  kilojoules: number | null;
  calories_kcal: number | null;
};

async function fetchActivities(
  db: Db,
  userId: string,
  since: string,
): Promise<ActivityLite[]> {
  const { data, error } = await db
    .from("activity")
    .select(
      "source, start_time, tz_offset_minutes, duration_sec, kilojoules, calories_kcal",
    )
    .eq("user_id", userId)
    .gte("start_time", `${since}T00:00:00Z`);
  if (error) throw new Error(`computeDerived(activities): ${error.message}`);
  return data ?? [];
}

type BodyLite = {
  measured_at: string;
  tz_offset_minutes: number | null;
  weight_kg: number | null;
  fat_ratio_pct: number | null;
};

async function fetchBodies(
  db: Db,
  userId: string,
  since: string,
): Promise<BodyLite[]> {
  const { data, error } = await db
    .from("body_measurement")
    .select("measured_at, tz_offset_minutes, weight_kg, fat_ratio_pct")
    .eq("user_id", userId)
    .gte("measured_at", `${since}T00:00:00Z`)
    .order("measured_at", { ascending: true });
  if (error) throw new Error(`computeDerived(bodies): ${error.message}`);
  return data ?? [];
}

// --- shaping helpers -------------------------------------------------------

/** Per-activity training load in kJ, with graceful fallbacks. */
function activityLoad(a: ActivityLite): number {
  if (a.kilojoules != null) return a.kilojoules;
  const fromKcal = kcalToKj(a.calories_kcal);
  if (fromKcal != null) return fromKcal;
  if (a.duration_sec != null) return (a.duration_sec / 60) * KJ_PER_MINUTE;
  return 0;
}

/**
 * Collapse per-source daily summaries into one value per day, preferring the
 * source that actually reports each metric (WHOOP leads recovery/HRV/strain;
 * anything non-null otherwise). This is itself a cross-source synthesis.
 */
function aggregateDaily(
  summaries: SummaryLite[],
  days: string[],
  index: Map<string, number>,
): DailyAgg[] {
  const out: DailyAgg[] = days.map(() => ({
    recovery: null,
    hrv: null,
    rhr: null,
    sleepHours: null,
    strain: null,
  }));

  // WHOOP first so it wins ties; others only fill gaps.
  const ordered = [...summaries].sort(
    (a, b) => sourceRank(a.source) - sourceRank(b.source),
  );

  for (const s of ordered) {
    const i = index.get(s.summary_date);
    if (i == null) continue;
    const day = out[i]!;
    if (day.recovery == null && s.recovery_score != null) {
      day.recovery = s.recovery_score;
    }
    if (day.hrv == null && s.hrv_ms != null) day.hrv = s.hrv_ms;
    if (day.rhr == null && s.resting_hr != null) day.rhr = s.resting_hr;
    if (day.strain == null && s.strain != null) day.strain = s.strain;
    if (s.sleep_duration_sec != null) {
      const hours = s.sleep_duration_sec / 3600;
      if (day.sleepHours == null || hours > day.sleepHours) day.sleepHours = hours;
    }
  }
  return out;
}

function sourceRank(source: string): number {
  return source === "whoop" ? 0 : source === "oura" ? 1 : 2;
}

/** Last measurement per day → weight/fat arrays aligned to the timeline. */
function bodySeries(
  bodies: BodyLite[],
  days: string[],
  index: Map<string, number>,
): { weight: (number | null)[]; fat: (number | null)[] } {
  const weight: (number | null)[] = days.map(() => null);
  const fat: (number | null)[] = days.map(() => null);
  for (const b of bodies) {
    const i = index.get(localDay(b.measured_at, b.tz_offset_minutes));
    if (i == null) continue;
    if (b.weight_kg != null) weight[i] = b.weight_kg; // ordered asc → last wins
    if (b.fat_ratio_pct != null) fat[i] = b.fat_ratio_pct;
  }
  return { weight, fat };
}

function computeBodyPenalty(
  rhr: number | null,
  rhrBaseline: number | null,
  hrv: number | null,
  hrvBaseline: number | null,
): number {
  let penalty = 0;
  if (rhr != null && rhrBaseline != null && rhr > rhrBaseline * 1.05) {
    penalty += 15;
  }
  if (hrv != null && hrvBaseline != null && hrv < hrvBaseline * 0.9) {
    penalty += 15;
  }
  return Math.min(40, penalty);
}

function lastSignalIndex(
  days: string[],
  s: {
    recovery: (number | null)[];
    hrv: (number | null)[];
    weight: (number | null)[];
    loads: number[];
  },
): number {
  for (let i = days.length - 1; i >= 0; i--) {
    if (
      s.recovery[i] != null ||
      s.hrv[i] != null ||
      s.weight[i] != null ||
      (s.loads[i] ?? 0) > 0
    ) {
      return i;
    }
  }
  return -1;
}

/** EWMA change between index `i` and `window` days earlier. */
function trendDelta(
  series: (number | null)[],
  i: number,
  window: number,
): number | null {
  const now = series[i];
  const then = series[Math.max(0, i - window)];
  if (now == null || then == null) return null;
  return now - then;
}

// --- pattern detection -----------------------------------------------------

function detectFlags(input: {
  i: number;
  hrv: (number | null)[];
  hrvBaseline: (number | null)[];
  rhr: (number | null)[];
  rhrBaseline: (number | null)[];
  acwr: { ratio: number | null }[];
  readiness: (number | null)[];
}): DerivedFlag[] {
  const { i, hrv, rhr, rhrBaseline, acwr, readiness } = input;
  const flags: DerivedFlag[] = [];

  // Declining HRV streak: consecutive days trending down, ending today.
  let hrvDecline = 0;
  for (let j = i; j > 0; j--) {
    const a = hrv[j];
    const b = hrv[j - 1];
    if (a != null && b != null && a < b) hrvDecline++;
    else break;
  }
  if (hrvDecline >= 2) {
    flags.push({
      type: "hrv_decline",
      severity: hrvDecline >= 3 ? "alert" : "warn",
      message: `HRV down ${hrvDecline} days running`,
    });
  }

  // Elevated resting HR vs baseline, consecutive days.
  let rhrElevated = 0;
  for (let j = i; j >= 0; j--) {
    const v = rhr[j];
    const base = rhrBaseline[j];
    if (v != null && base != null && v > base * 1.05) rhrElevated++;
    else break;
  }
  if (rhrElevated >= 2) {
    flags.push({
      type: "rhr_elevated",
      severity: "warn",
      message: `Resting HR elevated ${rhrElevated} days running`,
    });
  }

  // Training-load spike.
  const ratio = acwr[i]?.ratio ?? null;
  if (ratio != null && ratio > 1.4) {
    flags.push({
      type: "load_spike",
      severity: ratio > 1.6 ? "alert" : "warn",
      message: `Training load ${Math.round((ratio - 1) * 100)}% above your 4-week average`,
    });
  }

  // Positive reinforcement when everything lines up.
  const r = readiness[i];
  if (r != null && r >= 80 && flags.length === 0) {
    flags.push({
      type: "primed",
      severity: "info",
      message: "Fully recovered and balanced — green light",
    });
  }

  return flags;
}

function detectInsights(
  loads: number[],
  hrv: (number | null)[],
): DerivedInsight[] {
  const insights: DerivedInsight[] = [];
  for (const lag of [1, 2]) {
    const { r, n } = laggedCorrelation(loads, hrv, lag);
    if (r != null && n >= LAG_MIN_SAMPLES && Math.abs(r) >= CORR_MIN_ABS_R) {
      const dir = r < 0 ? "dips" : "rises";
      insights.push({
        type: `hrv_lag_${lag}`,
        message: `Your HRV ${dir} about ${lag} day${lag > 1 ? "s" : ""} after harder training`,
        detail: `r=${r.toFixed(2)} over ${n} paired days`,
      });
      break; // report the strongest single lag, not both
    }
  }
  return insights;
}
