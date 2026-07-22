/**
 * Load math with hard guard rails.
 *
 * The cardinal rule: NEVER sum load across incompatible `load_model`s into a
 * single number. A strength session and an endurance ride are different
 * currencies. Every function here operates within one load model at a time, and
 * ACWR is only defined for endurance (where an objective external-load proxy —
 * Strava kilojoules — exists). Other models expose duration and, once the user
 * logs it, RPE·duration (session-RPE) as their load estimate; until logged they
 * are `null`, never fabricated.
 */

import type { LoadModel } from "@/lib/coach/sport-taxonomy";

export interface GroupLoadInput {
  loadModel: LoadModel | null;
  durationSec: number | null;
  /** External-load proxy for endurance work (Strava). */
  kilojoules: number | null;
  /** Subjective rating of perceived exertion 1–10, once logged. */
  rpe: number | null;
}

export interface GroupLoad {
  model: LoadModel | null;
  /** Comparable load value within `model`, or null when not yet knowable. */
  value: number | null;
  unit: "kJ" | "session-RPE" | "min" | null;
}

/** Minimum endurance history (days) before an ACWR is trustworthy. */
export const ACWR_MIN_HISTORY_DAYS = 28;

/**
 * A single group's load, expressed in the natural unit for its model. Endurance
 * prefers kJ; anything with a logged RPE uses session-RPE (RPE × minutes);
 * otherwise we fall back to duration so the coach at least has a volume signal.
 */
export function groupLoad(input: GroupLoadInput): GroupLoad {
  const minutes = input.durationSec != null ? input.durationSec / 60 : null;

  if (input.rpe != null && minutes != null) {
    return { model: input.loadModel, value: input.rpe * minutes, unit: "session-RPE" };
  }
  if (input.loadModel === "endurance" && input.kilojoules != null) {
    return { model: "endurance", value: input.kilojoules, unit: "kJ" };
  }
  if (minutes != null) {
    return { model: input.loadModel, value: minutes, unit: "min" };
  }
  return { model: input.loadModel, value: null, unit: null };
}

/**
 * Sum loads ONLY across groups sharing a load model + unit. Throws if asked to
 * mix models — a deliberate tripwire so a caller can never accidentally add
 * strength and endurance into one figure.
 */
export function sumComparableLoad(loads: GroupLoad[]): {
  model: LoadModel | null;
  unit: GroupLoad["unit"];
  total: number;
} | null {
  const usable = loads.filter((l) => l.value != null);
  if (usable.length === 0) return null;
  const first = usable[0]!;
  for (const l of usable) {
    if (l.model !== first.model || l.unit !== first.unit) {
      throw new Error(
        `sumComparableLoad: refusing to sum incompatible loads (${first.model}/${first.unit} vs ${l.model}/${l.unit})`,
      );
    }
  }
  return {
    model: first.model,
    unit: first.unit,
    total: usable.reduce((acc, l) => acc + (l.value ?? 0), 0),
  };
}

/**
 * Acute:chronic workload ratio for one comparable series (values already summed
 * per day, same unit). acuteDays defaults to 7, chronicDays to 28. Returns null
 * when there isn't enough history to be meaningful.
 */
export function acwrFromDaily(
  dailyValues: { day: string; value: number }[],
  opts: { acuteDays?: number; chronicDays?: number } = {},
): number | null {
  const acuteDays = opts.acuteDays ?? 7;
  const chronicDays = opts.chronicDays ?? 28;
  if (dailyValues.length < chronicDays) return null;
  const sorted = [...dailyValues].sort((a, b) => a.day.localeCompare(b.day));
  const recent = sorted.slice(-chronicDays);
  const acute = recent.slice(-acuteDays);
  const acuteMean = acute.reduce((s, d) => s + d.value, 0) / acuteDays;
  const chronicMean = recent.reduce((s, d) => s + d.value, 0) / chronicDays;
  if (chronicMean <= 0) return null;
  return acuteMean / chronicMean;
}
