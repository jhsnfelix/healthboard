import "server-only";
import type OpenAI from "openai";
import { COACH_MODEL, getOpenAI } from "@/lib/coach/openai";
import { assembleContext } from "@/lib/coach/context";
import { SYSTEM_PROMPT, contextMessage } from "@/lib/coach/prompts";
import { TOOL_DEFS, createToolContext, runTool, type ProposalDraft } from "@/lib/coach/tools";
import { validateCitations } from "@/lib/coach/validate";
import { coachTurnSchema, type CoachTurn } from "@/lib/coach/schema";

/**
 * One coaching turn: assemble deterministic context, run a bounded tool-calling
 * loop, coerce the model into the structured CoachTurn, then validate citations
 * server-side. Any turn whose claims aren't grounded in retrieved data has its
 * ungrounded citations/plan-changes stripped and is downgraded to a hedge.
 */

const MAX_ITERATIONS = 6;
const MAX_TOOL_CALLS = 10;

export interface CoachTurnResult {
  turn: CoachTurn;
  /** Grounded proposals to persist (validation passed). */
  proposals: ProposalDraft[];
}

const STRUCTURE_INSTRUCTION = `Now output ONLY a JSON object with this shape:
{"assessment": string, "recommendation": string, "reasoning": string,
 "evidence_tier": "established"|"reasonable"|"speculative"|null,
 "citations": [{"kind":"kb"|"activity"|"metric"|"plan","ref":string}],
 "plan_changes": [{"day":"YYYY-MM-DD","action":"add"|"modify"|"remove","session":{"day","sport_family","intensity":"easy"|"moderate"|"hard"|"rest","duration_min":number|null,"notes":string|null}|null,"reason":string}],
 "confidence": number, "refusal": string|null}
Cite only data you retrieved via tools this turn.`;

export async function runCoachTurn(
  userId: string,
  userMessage: string,
  history: { role: "user" | "assistant"; content: string }[] = [],
  rollingSummary: string | null = null,
  feedbackHint: string | null = null,
): Promise<CoachTurnResult> {
  const client = getOpenAI();
  const context = await assembleContext(userId);

  if (!client) return { turn: deterministicFallback(context), proposals: [] };

  const ctx = createToolContext(userId);
  const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "system", content: contextMessage(context) },
    ...(rollingSummary
      ? [
          {
            role: "system" as const,
            content: `ATHLETE PROFILE (from earlier conversation): ${rollingSummary}`,
          },
        ]
      : []),
    ...(feedbackHint
      ? [{ role: "system" as const, content: feedbackHint }]
      : []),
    ...history.map((h) => ({ role: h.role, content: h.content })),
    { role: "user", content: userMessage },
  ];

  // Bounded tool-calling loop.
  for (let i = 0; i < MAX_ITERATIONS; i++) {
    const res = await client.chat.completions.create({
      model: COACH_MODEL,
      temperature: 0.3,
      messages,
      tools: TOOL_DEFS,
      tool_choice: ctx.toolCalls >= MAX_TOOL_CALLS ? "none" : "auto",
    });
    const msg = res.choices[0]?.message;
    if (!msg) break;
    messages.push(msg);
    if (!msg.tool_calls || msg.tool_calls.length === 0) break;

    for (const call of msg.tool_calls) {
      if (call.type !== "function") continue;
      let out: unknown;
      try {
        out = await runTool(ctx, call.function.name, call.function.arguments);
      } catch (err) {
        out = { error: err instanceof Error ? err.message : "tool failed" };
      }
      messages.push({
        role: "tool",
        tool_call_id: call.id,
        content: JSON.stringify(out),
      });
    }
  }

  // Force the structured turn.
  messages.push({ role: "system", content: STRUCTURE_INSTRUCTION });
  const structured = await client.chat.completions.create({
    model: COACH_MODEL,
    temperature: 0,
    response_format: { type: "json_object" },
    messages,
  });
  const raw = structured.choices[0]?.message?.content ?? "{}";
  let turn = safeParseTurn(raw);

  // Server-side citation enforcement.
  const validation = validateCitations(turn, ctx);
  if (!validation.ok) {
    const validCitations = turn.citations.filter(
      (c) => !validation.invalid.some((iv) => iv.kind === c.kind && iv.ref === c.ref),
    );
    turn = {
      ...turn,
      citations: validCitations,
      // Ungrounded → drop plan changes and hedge rather than persist them.
      plan_changes: [],
      confidence: Math.min(turn.confidence, 0.3),
      refusal:
        turn.refusal ??
        "I can't fully ground that recommendation in your data or the evidence base yet, so I'm holding off on plan changes.",
    };
    return { turn, proposals: [] };
  }

  return { turn, proposals: ctx.proposals };
}

function safeParseTurn(raw: string): CoachTurn {
  try {
    const parsed = coachTurnSchema.safeParse(JSON.parse(raw));
    if (parsed.success) return parsed.data;
  } catch {
    /* fall through */
  }
  return {
    assessment: "I couldn't produce a structured response this time.",
    recommendation: "Try asking again in a moment.",
    reasoning: "",
    evidence_tier: null,
    citations: [],
    plan_changes: [],
    confidence: 0,
    refusal: "Response formatting failed.",
  };
}

/** No-LLM behavior: describe the numbers deterministically, propose nothing. */
function deterministicFallback(
  context: Awaited<ReturnType<typeof assembleContext>>,
): CoachTurn {
  const r = context.readiness;
  const parts: string[] = [];
  if (r?.readiness != null) parts.push(`readiness ${Math.round(r.readiness)}`);
  if (r?.recovery != null) parts.push(`recovery ${Math.round(r.recovery)}%`);
  if (r?.acwr != null) parts.push(`load ratio ${r.acwr.toFixed(2)}`);
  const assessment = parts.length
    ? `Here's where you stand today: ${parts.join(", ")}.`
    : "I don't have enough synced data yet to assess today.";
  return {
    assessment,
    recommendation:
      "The AI coach isn't fully configured (no model key), so I can only report your numbers, not tailor advice.",
    reasoning: "",
    evidence_tier: null,
    citations: [],
    plan_changes: [],
    confidence: 0.2,
    refusal: "LLM coaching is disabled in this environment.",
  };
}
