import "server-only";
import { getAdminDb } from "@/lib/db/server";
import { CHEAP_MODEL, getOpenAI } from "@/lib/coach/openai";

/**
 * Rolling conversation summary for cost control. Only the most recent messages
 * are sent verbatim to the coach; older ones are condensed (cheap model) into a
 * durable athlete-profile summary stored in coach_athlete_context and injected
 * as a single system message. Best-effort and non-fatal.
 */

const SUMMARY_TRIGGER = 24; // total messages before we start summarizing
const KEEP_RECENT = 10; // messages left verbatim (matches chat HISTORY_LIMIT)

export async function getRollingSummary(userId: string): Promise<string | null> {
  const db = getAdminDb();
  const { data } = await db
    .from("coach_athlete_context")
    .select("summary")
    .eq("user_id", userId)
    .maybeSingle();
  return data?.summary ?? null;
}

/** Condense older messages when the transcript grows past the trigger. */
export async function maybeUpdateRollingSummary(userId: string): Promise<void> {
  const client = getOpenAI();
  if (!client) return;
  const db = getAdminDb();

  const { count } = await db
    .from("coach_chat_message")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .in("role", ["user", "assistant"]);
  if ((count ?? 0) < SUMMARY_TRIGGER) return;

  // Older messages = everything except the most recent KEEP_RECENT.
  const older = (count ?? 0) - KEEP_RECENT;
  if (older <= 0) return;
  const { data } = await db
    .from("coach_chat_message")
    .select("role, content, created_at")
    .eq("user_id", userId)
    .in("role", ["user", "assistant"])
    .order("created_at", { ascending: true })
    .limit(older);
  if (!data || data.length === 0) return;

  const prior = await getRollingSummary(userId);
  const transcript = data
    .map((m) => `${m.role}: ${m.content}`)
    .join("\n")
    .slice(0, 6000);

  try {
    const res = await client.chat.completions.create({
      model: CHEAP_MODEL,
      temperature: 0.2,
      max_tokens: 250,
      messages: [
        {
          role: "system",
          content:
            "Maintain a concise athlete profile summary (<= 150 words) for a training coach: goals, sports, constraints/injuries mentioned, preferences, and recurring patterns. Merge the prior summary with the new transcript. Keep only durable facts, not one-off chatter.",
        },
        {
          role: "user",
          content: `Prior summary:\n${prior ?? "(none)"}\n\nNew transcript:\n${transcript}`,
        },
      ],
    });
    const summary = res.choices[0]?.message?.content?.trim();
    if (!summary) return;
    await db
      .from("coach_athlete_context")
      .upsert({ user_id: userId, summary }, { onConflict: "user_id" });
  } catch {
    /* non-fatal */
  }
}
