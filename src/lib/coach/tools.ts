import "server-only";
import type OpenAI from "openai";
import { getAdminDb } from "@/lib/db/server";
import { searchKb } from "@/lib/coach/kb";
import { getActivePlanVersion } from "@/lib/coach/plan";
import { planChangeSchema, citationSchema } from "@/lib/coach/schema";
import { z } from "zod";
import type { PlanChange, Citation, EvidenceTier } from "@/lib/db/types";

/**
 * Narrow, server-implemented tools. The model can ONLY see data these return,
 * and every id/slug a tool exposes is registered so the citation validator can
 * reject any claim that cites data the coach never actually retrieved.
 *
 * `propose_plan_change` does NOT mutate the plan — it stages a proposal for the
 * user to approve later.
 */

export interface ProposalDraft {
  summary: string;
  changes: PlanChange[];
  citations: Citation[];
  evidence_tier: EvidenceTier | null;
}

export interface ToolContext {
  userId: string;
  /** Refs the coach is allowed to cite, accumulated as tools return data. */
  validRefs: {
    kb: Set<string>;
    activity: Set<string>;
    metric: Set<string>;
    plan: Set<string>;
  };
  proposals: ProposalDraft[];
  toolCalls: number;
}

export function createToolContext(userId: string): ToolContext {
  return {
    userId,
    validRefs: { kb: new Set(), activity: new Set(), metric: new Set(), plan: new Set() },
    proposals: [],
    toolCalls: 0,
  };
}

const METRIC_COLUMNS: Record<string, string> = {
  recovery: "recovery",
  hrv: "hrv_ms",
  rhr: "rhr",
  sleep: "sleep_hours",
  strain: "strain",
  acwr: "acwr",
  readiness: "readiness",
  weight: "weight_kg",
  training_load: "training_load",
};

export const TOOL_DEFS: OpenAI.Chat.Completions.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "get_activities",
      description:
        "List recent deduped activity GROUPS (never raw per-source rows). Each group is one session with a load_model and optional logged RPE.",
      parameters: {
        type: "object",
        properties: {
          days: { type: "number", description: "Look-back window in days (default 21, max 60)." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_metric_trend",
      description:
        "Daily series for a derived metric over N days. Metrics: recovery, hrv, rhr, sleep, strain, acwr, readiness, weight, training_load.",
      parameters: {
        type: "object",
        properties: {
          metric: { type: "string" },
          days: { type: "number", description: "Default 30, max 120." },
        },
        required: ["metric"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_plan",
      description: "Return the athlete's current active 7-day training plan (sessions).",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "get_kb",
      description:
        "Search the curated evidence knowledge base. Cite returned slugs to ground any physiological claim.",
      parameters: {
        type: "object",
        properties: { query: { type: "string" } },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "propose_plan_change",
      description:
        "Stage a plan change for the user to approve. Does NOT apply it. Provide a summary, the day-level changes, citations backing them, and an evidence tier.",
      parameters: {
        type: "object",
        properties: {
          summary: { type: "string" },
          changes: { type: "array", items: { type: "object" } },
          citations: { type: "array", items: { type: "object" } },
          evidence_tier: {
            type: "string",
            enum: ["established", "reasonable", "speculative"],
          },
        },
        required: ["summary", "changes"],
      },
    },
  },
];

const proposeArgsSchema = z.object({
  summary: z.string().min(1).max(400),
  changes: z.array(planChangeSchema).min(1).max(14),
  citations: z.array(citationSchema).max(20).default([]),
  evidence_tier: z
    .enum(["established", "reasonable", "speculative"])
    .nullable()
    .default(null),
});

export async function runTool(
  ctx: ToolContext,
  name: string,
  rawArgs: string,
): Promise<unknown> {
  ctx.toolCalls += 1;
  const args = safeParseArgs(rawArgs);
  const db = getAdminDb();

  switch (name) {
    case "get_activities": {
      const days = clampNum(args.days, 21, 1, 60);
      const since = new Date(Date.now() - days * 86_400_000).toISOString();
      const { data, error } = await db
        .from("activity_group")
        .select("id, start_time, sport_family, load_model, dedup_confidence, source_count")
        .eq("user_id", ctx.userId)
        .gte("start_time", since)
        .order("start_time", { ascending: false });
      if (error) throw new Error(error.message);
      const groups = data ?? [];
      for (const g of groups) ctx.validRefs.activity.add(g.id);
      return { groups };
    }
    case "get_metric_trend": {
      const metric = String(args.metric ?? "");
      const column = METRIC_COLUMNS[metric];
      if (!column) return { error: `unknown metric '${metric}'`, allowed: Object.keys(METRIC_COLUMNS) };
      const days = clampNum(args.days, 30, 1, 120);
      const since = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
      const { data, error } = await db
        .from("derived_daily")
        .select(`day, ${column}`)
        .eq("user_id", ctx.userId)
        .gte("day", since)
        .order("day", { ascending: true });
      if (error) throw new Error(error.message);
      ctx.validRefs.metric.add(metric);
      const rows = (data ?? []) as unknown as Record<string, unknown>[];
      const series = rows.map((r) => ({
        day: r.day as string,
        value: (r[column] ?? null) as number | null,
      }));
      return { metric, series };
    }
    case "get_plan": {
      const version = await getActivePlanVersion(ctx.userId);
      ctx.validRefs.plan.add("active");
      return { version: version?.version ?? null, sessions: version?.sessions ?? [] };
    }
    case "get_kb": {
      const entries = await searchKb(ctx.userId, String(args.query ?? ""));
      for (const e of entries) ctx.validRefs.kb.add(e.slug);
      return {
        entries: entries.map((e) => ({
          slug: e.slug,
          title: e.title,
          body: e.body,
          evidence_tier: e.evidence_tier,
        })),
      };
    }
    case "propose_plan_change": {
      const parsed = proposeArgsSchema.safeParse(args);
      if (!parsed.success) {
        return { error: "invalid proposal", issues: parsed.error.issues };
      }
      ctx.proposals.push({
        summary: parsed.data.summary,
        changes: parsed.data.changes,
        citations: parsed.data.citations,
        evidence_tier: parsed.data.evidence_tier,
      });
      return { staged: true, note: "Proposal staged for user approval." };
    }
    default:
      return { error: `unknown tool '${name}'` };
  }
}

function safeParseArgs(raw: string): Record<string, unknown> {
  try {
    const v = JSON.parse(raw || "{}");
    return typeof v === "object" && v ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function clampNum(v: unknown, dflt: number, min: number, max: number): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return dflt;
  return Math.max(min, Math.min(max, Math.round(n)));
}
