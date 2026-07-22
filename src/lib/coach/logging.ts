import "server-only";
import { getAdminDb } from "@/lib/db/server";
import { extractSessionFeedback } from "@/lib/coach/extraction";
import type { LogRequest } from "@/lib/coach/schema";
import type { SessionFlag, SessionLogRow } from "@/lib/db/types";

export interface LogResult {
  log: SessionLogRow;
  /** A follow-up the UI should surface when extraction was uncertain. */
  clarifyingQuestion: string | null;
}

/**
 * Persist a subjective session log. Two paths:
 *   - taps: RPE + preset flags come straight from the UI (authoritative).
 *   - text: run extraction, but NEVER overwrite a user-stated RPE/flag; the
 *     model only fills gaps. Low extraction confidence surfaces one clarifying
 *     question (returned, not stored) rather than guessing.
 *
 * Upserts on activity_group_id so re-logging the same session updates in place.
 */
export async function createSessionLog(
  userId: string,
  req: LogRequest,
): Promise<LogResult> {
  const db = getAdminDb();

  const userOverrides: Record<string, boolean> = {};
  if (req.rpe != null) userOverrides.rpe = true;
  if (req.flags.length > 0) userOverrides.flags = true;
  if (req.sentiment != null) userOverrides.sentiment = true;

  let rpeEstimate: number | null = null;
  let flags: SessionFlag[] = req.flags;
  let sentiment = req.sentiment;
  let extractionConfidence: number | null = null;
  let clarifyingQuestion: string | null = null;

  if (req.source === "text" && req.raw_text) {
    const ex = await extractSessionFeedback(req.raw_text);
    rpeEstimate = ex.rpe_estimate;
    extractionConfidence = ex.confidence;
    // Fill only what the user didn't state explicitly.
    if (!userOverrides.flags && ex.flags.length > 0) flags = ex.flags;
    if (!userOverrides.sentiment && ex.sentiment) sentiment = ex.sentiment;
    if (ex.confidence < 0.4) clarifyingQuestion = ex.clarifying_question;
  }

  const row: Partial<SessionLogRow> = {
    user_id: userId,
    activity_group_id: req.activity_group_id,
    raw_text: req.raw_text,
    rpe: req.rpe,
    rpe_estimate: rpeEstimate,
    flags,
    sentiment,
    source: req.source,
    extraction_confidence: extractionConfidence,
    user_overrides: userOverrides,
  };

  // A group can have exactly one log (unique index); upsert when linked so
  // editing feel/RPE replaces cleanly. Unlinked notes always insert.
  let saved: SessionLogRow;
  if (req.activity_group_id) {
    const { data, error } = await db
      .from("session_log")
      .upsert(row, { onConflict: "activity_group_id" })
      .select("*")
      .single();
    if (error) throw new Error(`createSessionLog(upsert): ${error.message}`);
    saved = data;
    // Resolve any pending prompt for this group.
    await db
      .from("coach_prompt")
      .update({ status: "answered" })
      .eq("user_id", userId)
      .eq("activity_group_id", req.activity_group_id)
      .eq("status", "pending");
  } else {
    const { data, error } = await db
      .from("session_log")
      .insert(row)
      .select("*")
      .single();
    if (error) throw new Error(`createSessionLog(insert): ${error.message}`);
    saved = data;
  }

  return { log: saved, clarifyingQuestion };
}

/** Recent logs for a user (chat context + history). */
export async function getRecentSessionLogs(
  userId: string,
  limit = 20,
): Promise<SessionLogRow[]> {
  const db = getAdminDb();
  const { data, error } = await db
    .from("session_log")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`getRecentSessionLogs: ${error.message}`);
  return data ?? [];
}
