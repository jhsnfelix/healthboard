import "server-only";
import { getAdminDb } from "@/lib/db/server";
import { runCoachTurn } from "@/lib/coach/agent";
import { getRollingSummary, maybeUpdateRollingSummary } from "@/lib/coach/summary";
import { routeIntent, EXCLUDED_REPLY } from "@/lib/coach/router";
import type { CoachTurn } from "@/lib/coach/schema";
import type { CoachChatMessageRow, PlanProposalRow } from "@/lib/db/types";

/**
 * Chat orchestration: rate-limit → persist user turn → route intent → (agent or
 * canned reply) → persist assistant turn + any grounded proposals. History is
 * capped to recent messages to bound token cost.
 */

const MAX_MESSAGES_PER_HOUR = 40;
const HISTORY_LIMIT = 10;

export class RateLimitError extends Error {}

export interface ChatResult {
  turn: CoachTurn;
  proposals: PlanProposalRow[];
  messageId: string;
}

export async function handleChatMessage(
  userId: string,
  message: string,
): Promise<ChatResult> {
  const db = getAdminDb();

  const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
  const { count } = await db
    .from("coach_chat_message")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("role", "user")
    .gte("created_at", hourAgo);
  if ((count ?? 0) >= MAX_MESSAGES_PER_HOUR) {
    throw new RateLimitError("Message rate limit reached — try again shortly.");
  }

  await insertMessage(userId, "user", message, null);

  const intent = await routeIntent(message);

  if (intent === "excluded") {
    const turn = cannedTurn(EXCLUDED_REPLY, "That topic is out of scope.");
    const id = await insertMessage(userId, "assistant", EXCLUDED_REPLY, turn);
    return { turn, proposals: [], messageId: id };
  }

  if (intent === "smalltalk") {
    const text =
      "Hey! Ask me about today's training, how a session should look given your recovery, or log how a workout felt.";
    const turn = cannedTurn(text, "Greeting.");
    const id = await insertMessage(userId, "assistant", text, turn);
    return { turn, proposals: [], messageId: id };
  }

  const [history, rollingSummary, feedbackHint] = await Promise.all([
    recentHistory(userId),
    getRollingSummary(userId),
    buildFeedbackHint(userId),
  ]);
  const { turn, proposals } = await runCoachTurn(
    userId,
    message,
    history,
    rollingSummary,
    feedbackHint,
  );

  // Persist grounded proposals for user approval.
  const savedProposals: PlanProposalRow[] = [];
  for (const p of proposals) {
    const { data, error } = await db
      .from("plan_proposal")
      .insert({
        user_id: userId,
        status: "pending",
        summary: p.summary,
        changes: p.changes,
        citations: p.citations,
        evidence_tier: p.evidence_tier,
      })
      .select("*")
      .single();
    if (!error && data) savedProposals.push(data);
  }

  const assistantText = renderAssistantText(turn);
  const id = await insertMessage(userId, "assistant", assistantText, turn);

  // Fold older chat into a durable summary once the transcript grows (non-fatal).
  await maybeUpdateRollingSummary(userId).catch(() => {});

  return { turn, proposals: savedProposals, messageId: id };
}

/**
 * Turn the athlete's thumbs up/down history into a short guidance hint. This is
 * how feedback "trains" the coach turn-to-turn: recent down-votes push it toward
 * concrete, data-grounded specificity; the last down-voted answer is quoted so
 * the model can avoid repeating that style. Resilient to a pre-0009 database.
 */
async function buildFeedbackHint(userId: string): Promise<string | null> {
  const db = getAdminDb();
  const { data, error } = await db
    .from("coach_chat_message")
    .select("content, feedback, created_at")
    .eq("user_id", userId)
    .eq("role", "assistant")
    .not("feedback", "is", null)
    .order("created_at", { ascending: false })
    .limit(20);
  if (error || !data || data.length === 0) return null;

  const up = data.filter((m) => m.feedback === 1).length;
  const down = data.filter((m) => m.feedback === -1).length;
  const lastDown = data.find((m) => m.feedback === -1);
  const lastUp = data.find((m) => m.feedback === 1);

  const parts = [
    `FEEDBACK SIGNAL: the athlete has rated your recent answers (${up} 👍, ${down} 👎).`,
  ];
  if (lastDown) {
    parts.push(
      `They were NOT satisfied with an answer that started: "${lastDown.content.slice(0, 200)}". Avoid that style — be more specific, concise, and explicitly tie advice to their numbers.`,
    );
  }
  if (lastUp) {
    parts.push(
      `They liked an answer like: "${lastUp.content.slice(0, 160)}". Keep that style.`,
    );
  }
  return parts.join(" ");
}

async function recentHistory(
  userId: string,
): Promise<{ role: "user" | "assistant"; content: string }[]> {
  const db = getAdminDb();
  const { data } = await db
    .from("coach_chat_message")
    .select("role, content")
    .eq("user_id", userId)
    .in("role", ["user", "assistant"])
    .order("created_at", { ascending: false })
    .limit(HISTORY_LIMIT);
  return (data ?? [])
    .reverse()
    .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));
}

async function insertMessage(
  userId: string,
  role: "user" | "assistant" | "system",
  content: string,
  turn: CoachTurn | null,
): Promise<string> {
  const db = getAdminDb();
  const { data, error } = await db
    .from("coach_chat_message")
    .insert({ user_id: userId, role, content, turn })
    .select("id")
    .single();
  if (error) throw new Error(`insertMessage: ${error.message}`);
  return data.id;
}

export async function getChatHistory(
  userId: string,
  limit = 30,
): Promise<CoachChatMessageRow[]> {
  const db = getAdminDb();
  const { data, error } = await db
    .from("coach_chat_message")
    .select("*")
    .eq("user_id", userId)
    .in("role", ["user", "assistant"])
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`getChatHistory: ${error.message}`);
  return (data ?? []).reverse();
}

function renderAssistantText(turn: CoachTurn): string {
  if (turn.refusal && turn.confidence < 0.3) return turn.refusal;
  const lines = [turn.assessment, turn.recommendation].filter(Boolean);
  if (turn.refusal) lines.push(turn.refusal);
  return lines.join("\n\n");
}

function cannedTurn(text: string, assessment: string): CoachTurn {
  return {
    assessment,
    recommendation: text,
    reasoning: "",
    evidence_tier: null,
    citations: [],
    plan_changes: [],
    confidence: 0.9,
    refusal: null,
  };
}
