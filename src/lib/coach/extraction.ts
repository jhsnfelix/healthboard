import "server-only";
import { CHEAP_MODEL, getOpenAI } from "@/lib/coach/openai";
import { extractionSchema, type Extraction } from "@/lib/coach/schema";

/**
 * Best-effort extraction of structured session feedback from free text using
 * the cheap model. Degrades to a deterministic regex pass (RPE only) when no
 * LLM is configured, and to an empty low-confidence result if the model errors.
 * NEVER throws — logging must succeed even if extraction doesn't.
 */
export async function extractSessionFeedback(text: string): Promise<Extraction> {
  const trimmed = text.trim();
  if (!trimmed) {
    return { rpe_estimate: null, flags: [], sentiment: null, confidence: 0, clarifying_question: null };
  }

  const client = getOpenAI();
  if (!client) return heuristicExtraction(trimmed);

  try {
    const res = await client.chat.completions.create({
      model: CHEAP_MODEL,
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content:
            "Extract structured training-session feedback from an athlete's note. " +
            "Return JSON with keys: rpe_estimate (0-10 number or null; 10 = maximal effort), " +
            "flags (array of {type, label} short tags like fatigued/sore/felt_strong), " +
            "sentiment ('positive'|'neutral'|'negative'|null), " +
            "confidence (0-1: how sure you are of the extraction), " +
            "clarifying_question (a single short question if confidence < 0.4, else null). " +
            "Do not invent an RPE the athlete didn't imply — use null when unclear.",
        },
        { role: "user", content: trimmed },
      ],
    });
    const content = res.choices[0]?.message?.content ?? "{}";
    const parsed = extractionSchema.safeParse(JSON.parse(content));
    if (parsed.success) return parsed.data;
    return heuristicExtraction(trimmed);
  } catch {
    return heuristicExtraction(trimmed);
  }
}

/** No-LLM fallback: pull an explicit "RPE 8" / "8/10" and coarse sentiment. */
function heuristicExtraction(text: string): Extraction {
  const lower = text.toLowerCase();
  let rpe: number | null = null;
  const rpeMatch = lower.match(/rpe\s*(\d{1,2})|(\d{1,2})\s*\/\s*10/);
  if (rpeMatch) {
    const n = Number(rpeMatch[1] ?? rpeMatch[2]);
    if (Number.isFinite(n) && n >= 0 && n <= 10) rpe = n;
  }
  const negative = /(tired|fatigu|sore|exhaust|bad|rough|terrible|hurt|pain|sick)/.test(lower);
  const positive = /(strong|great|good|easy|fresh|crushed|amazing|energ)/.test(lower);
  const sentiment = negative ? "negative" : positive ? "positive" : null;
  const flags: Extraction["flags"] = [];
  if (/sore/.test(lower)) flags.push({ type: "sore", label: "Sore" });
  if (/tired|fatigu|exhaust/.test(lower)) flags.push({ type: "fatigued", label: "Fatigued" });
  if (/strong|crushed|great/.test(lower)) flags.push({ type: "felt_strong", label: "Felt strong" });
  return {
    rpe_estimate: rpe,
    flags,
    sentiment,
    confidence: rpe != null || sentiment != null ? 0.4 : 0.1,
    clarifying_question: null,
  };
}
