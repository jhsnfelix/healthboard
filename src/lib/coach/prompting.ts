import "server-only";
import { getAdminDb } from "@/lib/db/server";
import { getCoachSettings, isQuietHours } from "@/lib/coach/settings";
import { loadModelLabel } from "@/lib/coach/sport-taxonomy";
import type { ActivityGroupRow, CoachPromptRow } from "@/lib/db/types";

/**
 * Enqueue at most one proactive question per NEW, unlogged activity group,
 * respecting the daily prompt budget and quiet hours. Called after group
 * rebuild in the sync pipeline. Non-fatal by contract (see engine).
 *
 * Rules:
 *   - Exactly one prompt per group (DB unique + prompted_at guard).
 *   - Skip groups the user already logged.
 *   - Only recent, finished sessions (no future/ongoing, nothing ancient).
 *   - Stay within the per-day capture cap; don't enqueue during quiet hours.
 *   - Low dedup confidence → ask "one session or two?" instead of feel/RPE.
 *
 * Prompts land in the Notifications inbox rather than a chain of popups, so the
 * window is wide enough to catch up after days away and the daily cap governs
 * how much can be captured in one go (not how much interrupts you — that's
 * decided at display time by session freshness).
 */
const RECENT_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

/**
 * Max prompts captured into the inbox per local day. Higher than the old
 * popup-era default because a silent inbox can hold a backlog without spamming;
 * the auto-open sheet is separately limited to genuinely fresh sessions.
 */
const ENQUEUE_DAILY_CAP = 25;

/** Pending prompts older than this age out to `expired` (inbox stays bounded). */
const PROMPT_EXPIRY_MS = 14 * 24 * 60 * 60 * 1000;

export async function enqueueProactivePrompts(userId: string): Promise<number> {
  const db = getAdminDb();
  const settings = await getCoachSettings(userId);
  if (isQuietHours(settings)) return 0;

  const now = Date.now();
  const since = new Date(now - RECENT_WINDOW_MS).toISOString();

  // Candidate groups: recent, finished, never prompted before.
  const { data: groups, error: gErr } = await db
    .from("activity_group")
    .select("*")
    .eq("user_id", userId)
    .is("prompted_at", null)
    .gte("start_time", since)
    .order("start_time", { ascending: false });
  if (gErr) throw new Error(`enqueueProactivePrompts(groups): ${gErr.message}`);
  const candidates = (groups ?? []).filter(
    (g) => new Date(g.end_time ?? g.start_time).getTime() <= now,
  );
  if (candidates.length === 0) return 0;

  // Skip groups the user already logged.
  const groupIds = candidates.map((g) => g.id);
  const { data: logs } = await db
    .from("session_log")
    .select("activity_group_id")
    .eq("user_id", userId)
    .in("activity_group_id", groupIds);
  const logged = new Set((logs ?? []).map((l) => l.activity_group_id));

  // Remaining daily budget (prompts created today, local).
  const localMs = now + settings.tz_offset_minutes * 60_000;
  const localDayStart = new Date(localMs);
  localDayStart.setUTCHours(0, 0, 0, 0);
  const dayStartUtc = new Date(
    localDayStart.getTime() - settings.tz_offset_minutes * 60_000,
  ).toISOString();
  const { count } = await db
    .from("coach_prompt")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .gte("created_at", dayStartUtc);
  let budget = ENQUEUE_DAILY_CAP - (count ?? 0);
  if (budget <= 0) return 0;

  let created = 0;
  for (const g of candidates) {
    if (budget <= 0) break;
    if (logged.has(g.id)) continue;
    const question = buildQuestion(g);
    const { error: insErr } = await db.from("coach_prompt").insert({
      user_id: userId,
      activity_group_id: g.id,
      status: "pending",
      kind: g.dedup_confidence === "low" ? "one_or_two" : "feel",
      question,
    });
    // Unique violation → already prompted concurrently; skip quietly.
    if (insErr) continue;
    await db
      .from("activity_group")
      .update({ prompted_at: new Date().toISOString() })
      .eq("id", g.id);
    budget -= 1;
    created += 1;
  }
  return created;
}

function buildQuestion(g: ActivityGroupRow): string {
  const label = g.sport_family ?? g.sport_type ?? loadModelLabel(g.load_model);
  if (g.dedup_confidence === "low") {
    return `I saw activity around ${shortTime(g.start_time)} — was that one ${label} session or two?`;
  }
  return `How did your ${label} session feel? (tap an RPE or tell me in a few words)`;
}

function shortTime(iso: string): string {
  return new Date(iso).toLocaleString("en-US", {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** Pending prompts for the chat/briefing surfaces. */
export async function getPendingPrompts(
  userId: string,
): Promise<CoachPromptRow[]> {
  const db = getAdminDb();
  const { data, error } = await db
    .from("coach_prompt")
    .select("*")
    .eq("user_id", userId)
    .eq("status", "pending")
    .order("created_at", { ascending: false });
  if (error) throw new Error(`getPendingPrompts: ${error.message}`);
  return data ?? [];
}

/** A pending prompt joined with its activity group's timing/sport, for the
 * Notifications inbox and the auto-open freshness check. */
export interface PendingPromptView {
  id: string;
  activityGroupId: string;
  kind: CoachPromptRow["kind"];
  question: string;
  createdAt: string;
  startTime: string | null;
  endTime: string | null;
  sportType: string | null;
  sportFamily: string | null;
}

/**
 * Pending prompts with their activity group's start/end/sport attached. Uses a
 * second query + in-memory join (matching getPromptContext) rather than a
 * nested select, since the hand-authored DB types don't model relationships.
 */
export async function getPendingPromptsWithContext(
  userId: string,
): Promise<PendingPromptView[]> {
  const prompts = await getPendingPrompts(userId);
  if (prompts.length === 0) return [];

  const db = getAdminDb();
  const groupIds = [...new Set(prompts.map((p) => p.activity_group_id))];
  const { data: groups, error } = await db
    .from("activity_group")
    .select("id, start_time, end_time, sport_type, sport_family")
    .in("id", groupIds);
  if (error) throw new Error(`getPendingPromptsWithContext: ${error.message}`);
  const byId = new Map((groups ?? []).map((g) => [g.id, g]));

  return prompts.map((p) => {
    const g = byId.get(p.activity_group_id);
    return {
      id: p.id,
      activityGroupId: p.activity_group_id,
      kind: p.kind,
      question: p.question,
      createdAt: p.created_at,
      startTime: g?.start_time ?? null,
      endTime: g?.end_time ?? null,
      sportType: g?.sport_type ?? null,
      sportFamily: g?.sport_family ?? null,
    };
  });
}

/**
 * Age out pending prompts past the capture window to `expired` so the inbox
 * can't grow without bound. Returns how many were expired. Idempotent and cheap
 * (no-op UPDATE when nothing is stale).
 */
export async function expireStalePrompts(userId: string): Promise<number> {
  const db = getAdminDb();
  const cutoff = new Date(Date.now() - PROMPT_EXPIRY_MS).toISOString();
  const { data, error } = await db
    .from("coach_prompt")
    .update({ status: "expired" })
    .eq("user_id", userId)
    .eq("status", "pending")
    .lt("created_at", cutoff)
    .select("id");
  if (error) throw new Error(`expireStalePrompts: ${error.message}`);
  return data?.length ?? 0;
}

export async function setPromptStatus(
  userId: string,
  promptId: string,
  status: CoachPromptRow["status"],
): Promise<void> {
  const db = getAdminDb();
  const { error } = await db
    .from("coach_prompt")
    .update({ status })
    .eq("user_id", userId)
    .eq("id", promptId);
  if (error) throw new Error(`setPromptStatus: ${error.message}`);
}
