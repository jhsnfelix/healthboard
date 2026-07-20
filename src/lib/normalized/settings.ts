import "server-only";
import { getAdminDb } from "@/lib/db/server";
import { isSource, SOURCES, type Source } from "@/lib/normalized/types";

const DEFAULT_PRIORITY: Source[] = ["whoop", "strava", "oura"];

/** User-configurable source priority used to pick the primary among dupes. */
export async function getUserSourcePriority(
  userId: string,
): Promise<Source[]> {
  const db = getAdminDb();
  const { data, error } = await db
    .from("user_settings")
    .select("source_priority")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(`getUserSourcePriority: ${error.message}`);
  const stored = data?.source_priority?.filter(isSource) ?? [];
  // Ensure every source appears exactly once, preserving stored order.
  const seen = new Set(stored);
  return [...stored, ...SOURCES.filter((s) => !seen.has(s))].slice(
    0,
    SOURCES.length,
  ) as Source[];
}

export { DEFAULT_PRIORITY };
