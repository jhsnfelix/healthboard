import { describe, expect, it } from "vitest";
import { validateCitations } from "./validate";
import { createToolContext } from "./tools";
import type { CoachTurn } from "./schema";

function turn(overrides: Partial<CoachTurn>): CoachTurn {
  return {
    assessment: "a",
    recommendation: "r",
    reasoning: "",
    evidence_tier: "reasonable",
    citations: [],
    plan_changes: [],
    confidence: 0.8,
    refusal: null,
    ...overrides,
  };
}

describe("validateCitations", () => {
  it("accepts citations that point at retrieved data", () => {
    const ctx = createToolContext("u1");
    ctx.validRefs.kb.add("sleep-recovery");
    ctx.validRefs.metric.add("recovery");
    const result = validateCitations(
      turn({
        citations: [
          { kind: "kb", ref: "sleep-recovery" },
          { kind: "metric", ref: "recovery" },
        ],
      }),
      ctx,
    );
    expect(result.ok).toBe(true);
  });

  it("rejects a citation the coach never retrieved", () => {
    const ctx = createToolContext("u1");
    const result = validateCitations(
      turn({ citations: [{ kind: "kb", ref: "made-up-slug" }] }),
      ctx,
    );
    expect(result.ok).toBe(false);
    expect(result.invalid[0]?.ref).toBe("made-up-slug");
  });

  it("rejects plan changes with no citations at all", () => {
    const ctx = createToolContext("u1");
    const result = validateCitations(
      turn({
        citations: [],
        plan_changes: [{ day: "2026-07-22", action: "modify", session: null, reason: "x" }],
      }),
      ctx,
    );
    expect(result.ok).toBe(false);
  });
});
