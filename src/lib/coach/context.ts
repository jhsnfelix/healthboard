import "server-only";
import { getAdminDb } from "@/lib/db/server";
import { ACWR_MIN_HISTORY_DAYS, groupLoad } from "@/lib/coach/load";
import { getActivePlanVersion } from "@/lib/coach/plan";
import type {
  ActivityGroupRow,
  DerivedDailyRow,
  PlanSession,
  SessionLogRow,
} from "@/lib/db/types";

/**
 * Deterministic context assembly. CODE — not the model — decides what data the
 * coach sees. The model only reads groups (never raw per-source rows), gets
 * today's derived readiness, the active plan, a load-by-family rollup, and
 * explicit sufficiency flags so it can hedge/decline when history is thin.
 */

export interface FamilyLoad {
  sportFamily: string;
  loadModel: string | null;
  sessions: number;
  /** Comparable load total within this family (unit varies by model). */
  loadTotal: number | null;
  unit: string | null;
}

export interface CoachContext {
  today: string;
  readiness: DerivedDailyRow | null;
  plan: PlanSession[] | null;
  planVersion: number | null;
  recentGroups: GroupView[];
  recentLogs: SessionLogRow[];
  loadByFamily: FamilyLoad[];
  sufficiency: {
    /** Enough endurance history (≥28 days) for a trustworthy ACWR. */
    acwrReady: boolean;
    enduranceHistoryDays: number;
    /** Any groups at all in the window. */
    hasRecentActivity: boolean;
    /** How many recent sessions carry subjective feedback. */
    loggedSessions: number;
  };
}

export interface GroupView {
  id: string;
  start: string;
  sportFamily: string | null;
  loadModel: string | null;
  durationMin: number | null;
  dedupConfidence: "high" | "low";
  logged: boolean;
  rpe: number | null;
}

const WINDOW_DAYS = 35;

/**
 * Short-lived context cache. The bundle is deterministic between syncs, so a
 * burst of coach calls (routing → turn → note) reuses one assembly. Invalidated
 * explicitly after sync rebuilds derived data.
 */
const CONTEXT_TTL_MS = 30_000;
const cache = new Map<string, { at: number; value: CoachContext }>();

export function invalidateContext(userId: string): void {
  cache.delete(userId);
}

export async function assembleContext(userId: string): Promise<CoachContext> {
  const hit = cache.get(userId);
  if (hit && Date.now() - hit.at < CONTEXT_TTL_MS) return hit.value;
  const value = await assembleContextUncached(userId);
  cache.set(userId, { at: Date.now(), value });
  return value;
}

async function assembleContextUncached(userId: string): Promise<CoachContext> {
  const db = getAdminDb();
  const today = new Date().toISOString().slice(0, 10);
  const since = new Date(Date.now() - WINDOW_DAYS * 86_400_000).toISOString();

  const [derivedRes, groupsRes, logsRes, planVersion] = await Promise.all([
    db
      .from("derived_daily")
      .select("*")
      .eq("user_id", userId)
      .order("day", { ascending: false })
      .limit(1)
      .maybeSingle(),
    db
      .from("activity_group")
      .select("*")
      .eq("user_id", userId)
      .gte("start_time", since)
      .order("start_time", { ascending: false }),
    db
      .from("session_log")
      .select("*")
      .eq("user_id", userId)
      .gte("created_at", since)
      .order("created_at", { ascending: false }),
    getActivePlanVersion(userId),
  ]);

  const groups = (groupsRes.data ?? []) as ActivityGroupRow[];
  const logs = (logsRes.data ?? []) as SessionLogRow[];
  const logByGroup = new Map(
    logs.filter((l) => l.activity_group_id).map((l) => [l.activity_group_id, l]),
  );

  // Pull member kilojoules/duration for load math (endurance = external load).
  const memberIds = groups.flatMap((g) => g.member_ids);
  const loadById = new Map<string, { kj: number | null; dur: number | null }>();
  if (memberIds.length > 0) {
    const { data: acts } = await db
      .from("activity")
      .select("id, kilojoules, duration_sec")
      .eq("user_id", userId)
      .in("id", memberIds);
    for (const a of acts ?? []) {
      loadById.set(a.id, { kj: a.kilojoules, dur: a.duration_sec });
    }
  }

  const recentGroups: GroupView[] = groups.map((g) => {
    const log = logByGroup.get(g.id) ?? null;
    const primary = loadById.get(g.primary_activity_id);
    return {
      id: g.id,
      start: g.start_time,
      sportFamily: g.sport_family,
      loadModel: g.load_model,
      durationMin: primary?.dur != null ? Math.round(primary.dur / 60) : null,
      dedupConfidence: g.dedup_confidence,
      logged: log != null,
      rpe: log?.rpe ?? log?.rpe_estimate ?? null,
    };
  });

  // Load-by-family rollup, each family summed only within its own model/unit.
  const byFamily = new Map<string, FamilyLoad>();
  for (const g of groups) {
    const family = g.sport_family ?? "other";
    const primary = loadById.get(g.primary_activity_id);
    const log = logByGroup.get(g.id);
    const load = groupLoad({
      loadModel: g.load_model,
      durationSec: primary?.dur ?? null,
      kilojoules: primary?.kj ?? null,
      rpe: log?.rpe ?? log?.rpe_estimate ?? null,
    });
    const cur = byFamily.get(family) ?? {
      sportFamily: family,
      loadModel: g.load_model,
      sessions: 0,
      loadTotal: null,
      unit: load.unit,
    };
    cur.sessions += 1;
    if (load.value != null) {
      cur.loadTotal = (cur.loadTotal ?? 0) + load.value;
      cur.unit = load.unit;
    }
    byFamily.set(family, cur);
  }

  const enduranceDays = new Set(
    groups
      .filter((g) => g.load_model === "endurance")
      .map((g) => g.start_time.slice(0, 10)),
  );

  return {
    today,
    readiness: derivedRes.data ?? null,
    plan: planVersion?.sessions ?? null,
    planVersion: planVersion?.version ?? null,
    recentGroups,
    recentLogs: logs,
    loadByFamily: [...byFamily.values()],
    sufficiency: {
      acwrReady: enduranceDays.size >= ACWR_MIN_HISTORY_DAYS,
      enduranceHistoryDays: enduranceDays.size,
      hasRecentActivity: groups.length > 0,
      loggedSessions: logs.length,
    },
  };
}
