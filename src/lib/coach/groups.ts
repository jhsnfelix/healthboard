import "server-only";
import { getAdminDb } from "@/lib/db/server";
import { classifySport, type LoadModel } from "@/lib/coach/sport-taxonomy";
import { overlapRatio, OVERLAP_THRESHOLD } from "@/lib/normalized/dedup";
import { isSource } from "@/lib/normalized/types";
import type { ActivityGroupRow } from "@/lib/db/types";

/**
 * Rebuild the user's `activity_group` rows from the current dedup state.
 *
 * A group is one deduped session: a primary activity plus any cross-source rows
 * flagged as its duplicates (`duplicate_of = primary.id`). The coach reads these
 * groups exclusively so the same workout logged by two devices counts once.
 *
 * Runs AFTER `applyDedup` in the sync pipeline. Groups are upserted on
 * (user_id, primary_activity_id) so a group's id — and its `prompted_at` state —
 * survives rebuilds; groups whose primary vanished are pruned.
 */

const NEAR_MISS_LOW = 0.5; // overlap in [LOW, THRESHOLD] → ambiguous "one or two?"
const SPLIT_GAP_MS = 12 * 60 * 1000; // groups < 12 min apart may be one session

interface ActivityLite {
  id: string;
  source: string;
  sport_type: string | null;
  start_time: string;
  end_time: string | null;
  load_model: string | null;
  is_primary: boolean;
  is_duplicate: boolean;
  duplicate_of: string | null;
}

export async function rebuildActivityGroups(userId: string): Promise<number> {
  const db = getAdminDb();
  const { data, error } = await db
    .from("activity")
    .select(
      "id, source, sport_type, start_time, end_time, load_model, is_primary, is_duplicate, duplicate_of",
    )
    .eq("user_id", userId);
  if (error) throw new Error(`rebuildActivityGroups(select): ${error.message}`);

  const rows = (data ?? []) as ActivityLite[];
  if (rows.length === 0) return 0;

  const byId = new Map(rows.map((r) => [r.id, r]));

  // Members keyed by their group's primary id. A primary anchors its own group;
  // duplicates attach to duplicate_of (falling back to themselves if the target
  // is missing, which shouldn't happen but keeps us robust).
  const membersByPrimary = new Map<string, ActivityLite[]>();
  const primaryOf = (r: ActivityLite): string =>
    r.is_duplicate && r.duplicate_of && byId.has(r.duplicate_of)
      ? r.duplicate_of
      : r.id;
  for (const r of rows) {
    const key = primaryOf(r);
    const arr = membersByPrimary.get(key);
    if (arr) arr.push(r);
    else membersByPrimary.set(key, [r]);
  }

  // Persist load_model on each raw activity (classified from its own sport_type).
  await backfillLoadModels(userId, rows);

  // Preserve prompted_at across rebuilds (keyed by stable primary id).
  const { data: existing } = await db
    .from("activity_group")
    .select("primary_activity_id, prompted_at")
    .eq("user_id", userId);
  const promptedByPrimary = new Map(
    (existing ?? []).map((g) => [g.primary_activity_id, g.prompted_at]),
  );

  const groupStarts = [...membersByPrimary.keys()]
    .map((pid) => byId.get(pid))
    .filter((r): r is ActivityLite => r != null)
    .map((r) => new Date(r.start_time).getTime())
    .sort((a, b) => a - b);

  const payload: Partial<ActivityGroupRow>[] = [];
  const keepPrimaryIds: string[] = [];

  for (const [primaryId, members] of membersByPrimary) {
    const primary = byId.get(primaryId);
    if (!primary) continue;
    keepPrimaryIds.push(primaryId);

    const cls = classifySport(primary.sport_type);
    const startMs = new Date(primary.start_time).getTime();
    const endMs = primary.end_time
      ? new Date(primary.end_time).getTime()
      : startMs;
    const sources = new Set(members.filter((m) => isSource(m.source)).map((m) => m.source));

    payload.push({
      user_id: userId,
      primary_activity_id: primaryId,
      start_time: primary.start_time,
      end_time: primary.end_time,
      sport_type: primary.sport_type,
      sport_family: cls.family,
      load_model: cls.loadModel,
      member_ids: members.map((m) => m.id),
      source_count: sources.size,
      dedup_confidence: groupConfidence(primary, rows, startMs, endMs, groupStarts)
        ? "high"
        : "low",
      prompted_at: promptedByPrimary.get(primaryId) ?? null,
    });
  }

  // Prune groups whose primary is no longer current (re-dedup changed things).
  const { data: current } = await db
    .from("activity_group")
    .select("primary_activity_id")
    .eq("user_id", userId);
  const stale = (current ?? [])
    .map((g) => g.primary_activity_id)
    .filter((pid) => !keepPrimaryIds.includes(pid));
  if (stale.length > 0) {
    await db
      .from("activity_group")
      .delete()
      .eq("user_id", userId)
      .in("primary_activity_id", stale);
  }

  if (payload.length > 0) {
    const { error: upErr } = await db
      .from("activity_group")
      .upsert(payload, { onConflict: "user_id,primary_activity_id" });
    if (upErr) throw new Error(`rebuildActivityGroups(upsert): ${upErr.message}`);
  }

  return payload.length;
}

/**
 * High confidence unless the session is ambiguous: a different-source activity
 * overlaps in the near-miss band (below the merge threshold but non-trivial), or
 * another group starts right after this one ends (possible split session).
 */
function groupConfidence(
  primary: ActivityLite,
  rows: ActivityLite[],
  startMs: number,
  endMs: number,
  groupStarts: number[],
): boolean {
  if (!primary.end_time) return true;
  const a = { id: primary.id, source: primary.source as never, startMs, endMs };
  for (const other of rows) {
    if (other.id === primary.id || !other.end_time) continue;
    if (other.source === primary.source) continue;
    const b = {
      id: other.id,
      source: other.source as never,
      startMs: new Date(other.start_time).getTime(),
      endMs: new Date(other.end_time).getTime(),
    };
    const ratio = overlapRatio(a, b);
    if (ratio >= NEAR_MISS_LOW && ratio <= OVERLAP_THRESHOLD) return false;
  }
  // Split-session check: any OTHER group starting within the gap after this end.
  for (const s of groupStarts) {
    if (s > endMs && s - endMs < SPLIT_GAP_MS) return false;
  }
  return true;
}

/** Write load_model onto raw activity rows whose stored value is out of date. */
async function backfillLoadModels(
  userId: string,
  rows: ActivityLite[],
): Promise<void> {
  const db = getAdminDb();
  const idsByModel = new Map<LoadModel, string[]>();
  for (const r of rows) {
    const model = classifySport(r.sport_type).loadModel;
    if (r.load_model === model) continue;
    const arr = idsByModel.get(model);
    if (arr) arr.push(r.id);
    else idsByModel.set(model, [r.id]);
  }
  await Promise.all(
    [...idsByModel].map(([model, ids]) =>
      db
        .from("activity")
        .update({ load_model: model })
        .eq("user_id", userId)
        .in("id", ids),
    ),
  );
}
