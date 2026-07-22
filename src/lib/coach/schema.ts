import { z } from "zod";

/**
 * Shared Zod schemas for coach I/O. These are the trust boundary: anything the
 * LLM returns is parsed through these before it touches the database, and API
 * request bodies are validated with them too.
 */

export const sessionFlagSchema = z.object({
  type: z.string().min(1).max(40),
  label: z.string().min(1).max(80),
});

export const sentimentSchema = z.enum(["positive", "neutral", "negative"]);

/** Result of the free-text → structured extraction pass (cheap model). */
export const extractionSchema = z.object({
  rpe_estimate: z.number().min(0).max(10).nullable(),
  flags: z.array(sessionFlagSchema).max(8).default([]),
  sentiment: sentimentSchema.nullable(),
  confidence: z.number().min(0).max(1),
  /** A single clarifying question when confidence is low; else null. */
  clarifying_question: z.string().max(200).nullable().default(null),
});
export type Extraction = z.infer<typeof extractionSchema>;

/** Preset flags offered in the tap-to-log UI. */
export const PRESET_FLAGS: { type: string; label: string }[] = [
  { type: "felt_strong", label: "Felt strong" },
  { type: "fatigued", label: "Fatigued" },
  { type: "sore", label: "Sore" },
  { type: "niggle", label: "Niggle / tweak" },
  { type: "poor_sleep", label: "Slept poorly" },
  { type: "stressed", label: "Stressed" },
  { type: "sick", label: "Under the weather" },
  { type: "great_session", label: "Great session" },
];

/** POST /api/coach/log body: tap path or free-text path. */
export const logRequestSchema = z.object({
  activity_group_id: z.string().uuid().nullable().default(null),
  source: z.enum(["text", "taps"]).default("text"),
  raw_text: z.string().max(2000).nullable().default(null),
  rpe: z.number().min(0).max(10).nullable().default(null),
  flags: z.array(sessionFlagSchema).max(8).default([]),
  sentiment: sentimentSchema.nullable().default(null),
});
export type LogRequest = z.infer<typeof logRequestSchema>;

// ---------------------------------------------------------------------------
// Plans + proposals + coach turn (Phase 3)
// ---------------------------------------------------------------------------

export const planSessionSchema = z.object({
  day: z.string(), // YYYY-MM-DD
  sport_family: z.string().min(1).max(40),
  intensity: z.enum(["easy", "moderate", "hard", "rest"]),
  duration_min: z.number().min(0).max(600).nullable().default(null),
  notes: z.string().max(280).nullable().default(null),
});
export type PlanSessionInput = z.infer<typeof planSessionSchema>;

export const planChangeSchema = z.object({
  day: z.string(),
  action: z.enum(["add", "modify", "remove"]),
  session: planSessionSchema.nullable().default(null),
  reason: z.string().min(1).max(280),
});

export const citationSchema = z.object({
  kind: z.enum(["kb", "activity", "metric", "plan"]),
  ref: z.string().min(1).max(120),
});

export const evidenceTierSchema = z.enum([
  "established",
  "reasonable",
  "speculative",
]);

/** The structured coach response. Every claim must be backed by a citation. */
export const coachTurnSchema = z.object({
  assessment: z.string().min(1).max(1200),
  recommendation: z.string().min(1).max(1200),
  reasoning: z.string().max(1600).default(""),
  evidence_tier: evidenceTierSchema.nullable().default(null),
  citations: z.array(citationSchema).max(20).default([]),
  plan_changes: z.array(planChangeSchema).max(14).default([]),
  confidence: z.number().min(0).max(1),
  /** Set when the coach declines or hedges due to insufficient data / exclusions. */
  refusal: z.string().max(600).nullable().default(null),
});
export type CoachTurn = z.infer<typeof coachTurnSchema>;

export const chatRequestSchema = z.object({
  message: z.string().min(1).max(2000),
});
