import "server-only";
import { getAdminDb } from "@/lib/db/server";
import { assignDuplicates, type DedupInput } from "@/lib/normalized/dedup";
import { isSource } from "@/lib/normalized/types";
import { getUserSourcePriority } from "@/lib/normalized/settings";

/**
 * Recompute duplicate flags across ALL of a user's activities and persist only
 * the rows whose flags changed. Runs after each sync because a newly imported
 * activity can duplicate a pre-existing one from another source.
 */
export async function applyDedup(userId: string): Promise<number> {
  const db = getAdminDb();
  const { data, error } = await db
    .from("activity")
    .select("id, source, start_time, end_time, is_primary, is_duplicate, duplicate_of")
    .eq("user_id", userId);
  if (error) throw new Error(`applyDedup(select): ${error.message}`);
  if (!data || data.length === 0) return 0;

  const priority = await getUserSourcePriority(userId);

  const inputs: DedupInput[] = data
    .filter((r) => isSource(r.source) && r.end_time)
    .map((r) => ({
      id: r.id,
      source: r.source as DedupInput["source"],
      startMs: new Date(r.start_time).getTime(),
      endMs: new Date(r.end_time as string).getTime(),
    }));

  const assignments = assignDuplicates(inputs, priority);
  const prev = new Map(data.map((r) => [r.id, r]));

  let changed = 0;
  for (const a of assignments) {
    const before = prev.get(a.id);
    if (
      before &&
      before.is_primary === a.isPrimary &&
      before.is_duplicate === a.isDuplicate &&
      (before.duplicate_of ?? null) === a.duplicateOf
    ) {
      continue;
    }
    const { error: upErr } = await db
      .from("activity")
      .update({
        is_primary: a.isPrimary,
        is_duplicate: a.isDuplicate,
        duplicate_of: a.duplicateOf,
      })
      .eq("id", a.id);
    if (upErr) throw new Error(`applyDedup(update): ${upErr.message}`);
    changed++;
  }
  return changed;
}
