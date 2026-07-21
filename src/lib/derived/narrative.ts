import type { DerivedFlag } from "@/lib/db/types";

/**
 * Deterministic, template-based narrative generation. NOT an LLM — it turns the
 * computed cross-source numbers into one plain-language headline + a readiness
 * sentence. Kept pure so the phrasing is testable and never fabricates a claim
 * a number doesn't support (each clause is gated on the data being present).
 */

export interface NarrativeContext {
  readiness: number | null;
  recovery: number | null;
  hrvPct: number | null; // vs baseline
  acwr: number | null;
  weightDeltaKg: number | null; // EWMA change over the trailing window
  bodyFatDeltaPct: number | null;
  hasWhoop: boolean;
  hasStrava: boolean;
  hasWithings: boolean;
  flags: DerivedFlag[];
}

export interface Narrative {
  headline: string;
  sentence: string;
}

function readinessWord(score: number | null): string {
  if (score == null) return "still learning your patterns";
  if (score >= 80) return "primed";
  if (score >= 67) return "recovered";
  if (score >= 50) return "moderately ready";
  if (score >= 34) return "under-recovered";
  return "run down";
}

function loadPhrase(acwr: number | null): string | null {
  if (acwr == null) return null;
  const pct = Math.round((acwr - 1) * 100);
  if (acwr > 1.5) return `training load is spiking (${pct}% above your 4-week norm)`;
  if (acwr > 1.3) return "training load is climbing";
  if (acwr >= 0.8) return "training load is balanced";
  if (acwr >= 0.5) return "training load is easing off";
  return "you've been resting more than training";
}

function bodyPhrase(
  weightDeltaKg: number | null,
  bodyFatDeltaPct: number | null,
): string | null {
  if (weightDeltaKg != null && Math.abs(weightDeltaKg) >= 0.3) {
    const dir = weightDeltaKg < 0 ? "down" : "up";
    const fat =
      bodyFatDeltaPct != null && Math.abs(bodyFatDeltaPct) >= 0.3
        ? `, body fat ${bodyFatDeltaPct < 0 ? "down" : "up"} ${Math.abs(bodyFatDeltaPct).toFixed(1)}pt`
        : "";
    return `weight is trending ${dir} ${Math.abs(weightDeltaKg).toFixed(1)}kg${fat}`;
  }
  if (bodyFatDeltaPct != null && Math.abs(bodyFatDeltaPct) >= 0.3) {
    return `body fat is trending ${bodyFatDeltaPct < 0 ? "down" : "up"} ${Math.abs(bodyFatDeltaPct).toFixed(1)}pt`;
  }
  return null;
}

function recommendation(
  readiness: number | null,
  acwr: number | null,
): string {
  if (readiness == null) return "keep logging to unlock daily guidance";
  if (readiness >= 67) {
    return acwr != null && acwr > 1.5
      ? "the tank is full, but watch that load spike"
      : "a good day to train hard if you want to";
  }
  if (readiness >= 50) return "fine for moderate work — listen to your body";
  return acwr != null && acwr > 1.3
    ? "prioritize recovery; you're digging into a hole"
    : "take it easy today and let your system rebound";
}

export function composeNarrative(ctx: NarrativeContext): Narrative {
  const clauses: string[] = [];
  clauses.push(`You're ${readinessWord(ctx.readiness)}`);

  const load = loadPhrase(ctx.acwr);
  if (load) clauses.push(load);

  const body = bodyPhrase(ctx.weightDeltaKg, ctx.bodyFatDeltaPct);
  if (body) clauses.push(body);

  const headline = `${clauses.join(", ")} — ${recommendation(ctx.readiness, ctx.acwr)}.`;

  // Readiness sentence: the score's main drivers, kept to the strongest signal.
  const drivers: string[] = [];
  if (ctx.recovery != null) drivers.push(`recovery ${Math.round(ctx.recovery)}%`);
  if (ctx.hrvPct != null && Math.abs(ctx.hrvPct) >= 5) {
    drivers.push(`HRV ${ctx.hrvPct > 0 ? "above" : "below"} baseline`);
  }
  if (ctx.acwr != null) drivers.push(`load ratio ${ctx.acwr.toFixed(2)}`);
  const topFlag = ctx.flags.find((f) => f.severity !== "info");
  if (topFlag) drivers.push(topFlag.message.toLowerCase());

  const sentence =
    ctx.readiness == null
      ? "Not enough history yet to score your readiness."
      : drivers.length > 0
        ? `Readiness ${ctx.readiness}/100 — driven by ${drivers.slice(0, 3).join(", ")}.`
        : `Readiness ${ctx.readiness}/100.`;

  return { headline, sentence };
}
