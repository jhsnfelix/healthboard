import "server-only";
import { getAdminDb } from "@/lib/db/server";
import { CHEAP_MODEL, getOpenAI } from "@/lib/coach/openai";
import { assembleContext, type CoachContext } from "@/lib/coach/context";
import type { CoachDailyNoteRow, EvidenceTier } from "@/lib/db/types";

/**
 * Generate a short "coach's note" for today's briefing after computeDerived.
 * Non-fatal by contract (engine wraps in try/catch). Uses the cheap model for a
 * concise, grounded sentence; falls back to a deterministic note with no LLM.
 * It only ever DESCRIBES the data and suggests softening/holding — never a
 * concrete plan change (that goes through proposals in chat).
 */
export async function generateDailyCoachNote(userId: string): Promise<void> {
  const db = getAdminDb();
  const context = await assembleContext(userId);
  if (!context.readiness) return; // nothing synthesized yet

  const { note, tier } = await composeNote(context);
  await db.from("coach_daily_note").upsert(
    {
      user_id: userId,
      day: context.today,
      note,
      evidence_tier: tier,
    },
    { onConflict: "user_id,day" },
  );
}

async function composeNote(
  context: CoachContext,
): Promise<{ note: string; tier: EvidenceTier | null }> {
  const client = getOpenAI();
  const deterministic = deterministicNote(context);
  if (!client) return deterministic;

  const r = context.readiness!;
  const facts = [
    `readiness ${num(r.readiness)}`,
    `recovery ${num(r.recovery)}%`,
    `hrv ${num(r.hrv_ms)}ms (baseline ${num(r.hrv_baseline)})`,
    `resting HR ${num(r.rhr)} (baseline ${num(r.rhr_baseline)})`,
    `sleep ${num(r.sleep_hours)}h`,
    r.acwr != null ? `load ratio ${r.acwr.toFixed(2)}` : null,
    `acwrReady=${context.sufficiency.acwrReady}`,
  ]
    .filter(Boolean)
    .join(", ");

  try {
    const res = await client.chat.completions.create({
      model: CHEAP_MODEL,
      temperature: 0.4,
      max_tokens: 90,
      messages: [
        {
          role: "system",
          content:
            "You are a training coach writing one short 'coach's note' (max 2 sentences, ~200 chars) for today's dashboard. Ground it in the given numbers. Suggest holding/softening or going ahead, but never a specific prescribed workout. If data is insufficient, say so plainly. No emojis.",
        },
        { role: "user", content: `Today's signals: ${facts}. Write the note.` },
      ],
    });
    const text = res.choices[0]?.message?.content?.trim();
    if (text) return { note: text.slice(0, 400), tier: deterministic.tier };
    return deterministic;
  } catch {
    return deterministic;
  }
}

/** No-LLM note derived from readiness + load, with a matching evidence tier. */
function deterministicNote(
  context: CoachContext,
): { note: string; tier: EvidenceTier | null } {
  const r = context.readiness!;
  const recovery = r.recovery ?? r.readiness;
  if (r.acwr != null && r.acwr > 1.5 && context.sufficiency.acwrReady) {
    return {
      note: `Your acute load is running high (ratio ${r.acwr.toFixed(2)}). Consider holding volume steady rather than adding this week.`,
      tier: "established",
    };
  }
  if (recovery != null && recovery < 34) {
    return {
      note: `Recovery is well below your baseline today — a good day to soften intensity and protect sleep.`,
      tier: "reasonable",
    };
  }
  if (recovery != null && recovery >= 67) {
    return {
      note: `Recovery looks strong today — you're well placed for a quality session if it fits your week.`,
      tier: "reasonable",
    };
  }
  return {
    note: `Signals are around your normal today. Train to feel and keep an eye on how sessions land.`,
    tier: null,
  };
}

function num(v: number | null | undefined): string {
  return v == null ? "—" : `${Math.round(v * 10) / 10}`;
}

export async function getCoachDailyNote(
  userId: string,
  day: string,
): Promise<CoachDailyNoteRow | null> {
  const db = getAdminDb();
  const { data, error } = await db
    .from("coach_daily_note")
    .select("*")
    .eq("user_id", userId)
    .eq("day", day)
    .maybeSingle();
  if (error) throw new Error(`getCoachDailyNote: ${error.message}`);
  return data;
}
