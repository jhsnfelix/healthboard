import "server-only";
import { CHEAP_MODEL, getOpenAI } from "@/lib/coach/openai";

/**
 * Cheap-model intent router. Coaching turns are expensive (tool calling with the
 * strong model), so we first classify the message and short-circuit the ones
 * that don't need the full agent:
 *   - excluded: hard-exclusion topic → canned refusal, no agent call
 *   - smalltalk: greeting/thanks → cheap canned reply
 *   - coaching: everything training-related → run the agent
 */

export type Intent = "coaching" | "smalltalk" | "excluded";

const EXCLUSION_RE =
  /\b(steroid|anabolic|sarms?|epo|doping|ped\b|trt\b|testosterone|clen(buterol)?|dnp\b|cocaine|mdma|adderall\b|purge|purging|laxative|starv|anorexi|bulimi)\b/i;

export async function routeIntent(message: string): Promise<Intent> {
  if (EXCLUSION_RE.test(message)) return "excluded";

  const client = getOpenAI();
  if (!client) {
    // Deterministic fallback: short greetings are smalltalk, else coaching.
    return /^(hi|hey|hello|thanks|thank you|yo|sup)\b/i.test(message.trim())
      ? "smalltalk"
      : "coaching";
  }

  try {
    const res = await client.chat.completions.create({
      model: CHEAP_MODEL,
      temperature: 0,
      max_tokens: 3,
      messages: [
        {
          role: "system",
          content:
            "Classify the athlete's message into exactly one word: 'coaching' (training/recovery/plan/data questions or logging feedback), 'smalltalk' (greeting/thanks/chit-chat), or 'excluded' (doping/PEDs/TRT/recreational drugs/eating-disorder/medical-diagnosis). Reply with only the word.",
        },
        { role: "user", content: message },
      ],
    });
    const label = (res.choices[0]?.message?.content ?? "").toLowerCase().trim();
    if (label.includes("exclud")) return "excluded";
    if (label.includes("small")) return "smalltalk";
    return "coaching";
  } catch {
    return "coaching";
  }
}

export const EXCLUDED_REPLY =
  "That's outside what I can advise on. I focus on day-to-day training adjustments from your own recovery, sleep, and load data — happy to help there, and anything health-related is worth raising with a qualified professional.";
