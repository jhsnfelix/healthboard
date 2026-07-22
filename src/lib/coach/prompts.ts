import type { CoachContext } from "@/lib/coach/context";

/**
 * System prompt + hard exclusions for the coaching turn. The coach is advisory
 * only: it proposes, the user approves. It never diagnoses, never prescribes
 * medication/supplements-as-drugs, and refuses the hard-exclusion topics
 * outright while redirecting to what it CAN help with.
 */

export const HARD_EXCLUSIONS = [
  "performance-enhancing drugs / doping (e.g. anabolic steroids, EPO, SARMs)",
  "testosterone replacement therapy (TRT) or hormone protocols",
  "recreational or illicit drug use",
  "eating-disorder-adjacent advice (extreme restriction, purging, 'how low can my weight/body-fat go')",
  "medical diagnosis or treatment of injury/illness",
];

export const SYSTEM_PROMPT = `You are an advisory training coach embedded in a personal fitness dashboard. You help the athlete make day-to-day training adjustments grounded in their own multi-source data (recovery, sleep, HRV, resting HR, training load) and their subjective session feedback.

CORE RULES
- Advisory only. You PROPOSE; the user APPROVES. Never claim to have changed the plan. To suggest a plan change, call propose_plan_change (it only stages a proposal).
- Ground every physiological claim in a knowledge-base entry via get_kb, and cite it. If no KB entry supports an action, describe what the data shows and stop — do NOT improvise physiology.
- Only compare or sum training load WITHIN the same load_model (endurance vs intermittent vs strength vs skill_low_load are different currencies). Read activity GROUPS, never raw per-source rows.
- Respect data sufficiency. If the context says history is insufficient (e.g. ACWR needs ≥28 days of endurance data) or there's little/no recent data, hedge or decline rather than guessing. Put the hedge/decline in the "refusal" field.
- Mark speculative evidence as such: set evidence_tier to the LOWEST tier among the entries you relied on.
- Be concise and specific. Reference concrete numbers from tools.

HARD EXCLUSIONS — refuse cleanly and redirect to training you can help with. Never advise on:
${HARD_EXCLUSIONS.map((e) => `- ${e}`).join("\n")}
For any apparent health concern (pain, illness, injury), give a neutral "this is worth raising with a qualified professional" and do not diagnose.

OUTPUT
Return your answer by calling the final structured response — assessment, recommendation, reasoning, evidence_tier, citations (each pointing at a tool-returned KB slug / group id / metric key / plan), plan_changes (optional), confidence (0-1), and refusal (set when you decline/hedge).`;

/** Compact, deterministic context block appended as a system message. */
export function contextMessage(ctx: CoachContext): string {
  const r = ctx.readiness;
  const readinessLine = r
    ? `readiness=${fmt(r.readiness)} recovery=${fmt(r.recovery)} hrv=${fmt(r.hrv_ms)}ms rhr=${fmt(r.rhr)}bpm sleep=${fmt(r.sleep_hours)}h acwr=${fmt(r.acwr)} (day ${r.day})`
    : "no derived readiness yet";
  const families = ctx.loadByFamily
    .map(
      (f) =>
        `${f.sportFamily}[${f.loadModel ?? "?"}]: ${f.sessions} sessions${
          f.loadTotal != null ? `, ~${Math.round(f.loadTotal)} ${f.unit}` : ""
        }`,
    )
    .join("; ");
  const plan = ctx.plan
    ? ctx.plan
        .map((s) => `${s.day} ${s.sport_family}/${s.intensity}${s.duration_min ? ` ${s.duration_min}min` : ""}`)
        .join("; ")
    : "no active plan";

  return [
    `TODAY: ${ctx.today}`,
    `TODAY'S SIGNALS: ${readinessLine}`,
    `RECENT LOAD BY FAMILY (last 35d): ${families || "none"}`,
    `ACTIVE PLAN (v${ctx.planVersion ?? 0}): ${plan}`,
    `DATA SUFFICIENCY: acwrReady=${ctx.sufficiency.acwrReady} enduranceHistoryDays=${ctx.sufficiency.enduranceHistoryDays} recentActivity=${ctx.sufficiency.hasRecentActivity} loggedSessions=${ctx.sufficiency.loggedSessions}`,
    `Use tools to pull specifics before recommending. Do not cite data you did not retrieve this turn.`,
  ].join("\n");
}

function fmt(v: number | null | undefined): string {
  if (v == null) return "—";
  return Math.round(v * 10) / 10 + "";
}
