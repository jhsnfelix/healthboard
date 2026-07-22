import "server-only";
import type { CoachTurn } from "@/lib/coach/schema";
import type { ToolContext } from "@/lib/coach/tools";

/**
 * Server-side citation validation. Every citation the coach emits must point at
 * data a tool actually returned this turn (a KB slug, a group id, a metric key,
 * or the active plan). Any dangling citation fails the turn — this is the guard
 * against invented physiology and hallucinated data references.
 */

export interface ValidationResult {
  ok: boolean;
  invalid: { kind: string; ref: string }[];
}

export function validateCitations(
  turn: CoachTurn,
  ctx: ToolContext,
): ValidationResult {
  const invalid: { kind: string; ref: string }[] = [];

  const check = (kind: string, ref: string, set: Set<string>) => {
    if (!set.has(ref)) invalid.push({ kind, ref });
  };

  for (const c of turn.citations) {
    switch (c.kind) {
      case "kb":
        check("kb", c.ref, ctx.validRefs.kb);
        break;
      case "activity":
        check("activity", c.ref, ctx.validRefs.activity);
        break;
      case "metric":
        check("metric", c.ref, ctx.validRefs.metric);
        break;
      case "plan":
        check("plan", c.ref, ctx.validRefs.plan);
        break;
    }
  }

  // A proposal with plan_changes must carry at least one citation, so a change
  // can never be recommended without grounding.
  if (turn.plan_changes.length > 0 && turn.citations.length === 0) {
    invalid.push({ kind: "plan_changes", ref: "missing-citation" });
  }

  return { ok: invalid.length === 0, invalid };
}
