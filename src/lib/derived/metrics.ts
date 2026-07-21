/**
 * Pure, side-effect-free math for the derived-metrics layer. Everything here is
 * unit-testable in isolation; the orchestrator (compute.ts) feeds it series read
 * from the normalized store and persists the results. Keeping the numerics here
 * means the readiness heuristic and its weights stay easy to tune.
 */

export function clamp(v: number, lo = 0, hi = 100): number {
  return Math.max(lo, Math.min(hi, v));
}

export function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/**
 * Rolling personal baseline: for each index, the mean of up to `window`
 * non-null values STRICTLY BEFORE it ("your normal", excluding today). Returns
 * null until at least `minSamples` prior values exist, so we never compare
 * against a baseline built from one or two noisy days.
 */
export function rollingBaseline(
  values: (number | null)[],
  window: number,
  minSamples = 5,
): (number | null)[] {
  return values.map((_, i) => {
    const prior: number[] = [];
    for (let j = Math.max(0, i - window); j < i; j++) {
      const v = values[j];
      if (v != null && !Number.isNaN(v)) prior.push(v);
    }
    return prior.length >= minSamples ? mean(prior) : null;
  });
}

/**
 * Exponentially weighted moving average. Nulls hold the previous smoothed value
 * (so the line is continuous through gaps); output is null until the first real
 * value. `alpha` in (0,1] — smaller is smoother.
 */
export function ewma(values: (number | null)[], alpha: number): (number | null)[] {
  let prev: number | null = null;
  return values.map((v) => {
    if (v == null || Number.isNaN(v)) return prev;
    prev = prev == null ? v : alpha * v + (1 - alpha) * prev;
    return prev;
  });
}

/** Mean of the `window` values ending at (and including) index `i`. */
export function rollingMean(values: number[], i: number, window: number): number | null {
  const start = Math.max(0, i - window + 1);
  const slice = values.slice(start, i + 1);
  return mean(slice);
}

export interface Acwr {
  acute: number | null;
  chronic: number | null;
  ratio: number | null;
}

/**
 * Acute:chronic workload ratio at index `i`: 7-day mean load ÷ 28-day mean load.
 * Suppressed (ratio null) until there's enough history to be meaningful, so a
 * brand-new connection doesn't flash a wild ratio off two data points.
 */
export function computeAcwr(
  loads: number[],
  i: number,
  minHistory = 14,
  acuteWindow = 7,
  chronicWindow = 28,
): Acwr {
  if (i + 1 < minHistory) return { acute: null, chronic: null, ratio: null };
  const acute = rollingMean(loads, i, acuteWindow);
  const chronic = rollingMean(loads, i, chronicWindow);
  const ratio =
    acute != null && chronic != null && chronic > 0 ? acute / chronic : null;
  return { acute, chronic, ratio };
}

/** Pearson correlation of two equal-length numeric arrays; null if degenerate. */
export function pearson(x: number[], y: number[]): number | null {
  const n = Math.min(x.length, y.length);
  if (n < 3) return null;
  const mx = mean(x.slice(0, n))!;
  const my = mean(y.slice(0, n))!;
  let num = 0;
  let dx2 = 0;
  let dy2 = 0;
  for (let i = 0; i < n; i++) {
    const a = x[i]! - mx;
    const b = y[i]! - my;
    num += a * b;
    dx2 += a * a;
    dy2 += b * b;
  }
  if (dx2 === 0 || dy2 === 0) return null;
  return num / Math.sqrt(dx2 * dy2);
}

export interface LagResult {
  r: number | null;
  n: number;
}

/**
 * Correlate today's training load with the change in HRV `lag` days later.
 * A meaningful negative r means "hard days tend to suppress HRV a day or two
 * on". Returns n so callers can suppress the insight below a sample threshold.
 */
export function laggedCorrelation(
  loads: (number | null)[],
  hrv: (number | null)[],
  lag: number,
): LagResult {
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i + lag < loads.length; i++) {
    const load = loads[i];
    const hrvBefore = hrv[i];
    const hrvAfter = hrv[i + lag];
    if (
      load == null ||
      hrvBefore == null ||
      hrvAfter == null ||
      Number.isNaN(load) ||
      Number.isNaN(hrvBefore) ||
      Number.isNaN(hrvAfter)
    ) {
      continue;
    }
    xs.push(load);
    ys.push(hrvAfter - hrvBefore);
  }
  return { r: pearson(xs, ys), n: xs.length };
}

// --- Readiness heuristic (tunable) -----------------------------------------

/** Relative weights of the three readiness components; renormalized per-day. */
export const READINESS_WEIGHTS = {
  recovery: 0.55,
  load: 0.3,
  body: 0.15,
} as const;

/** Map an ACWR onto a 0-100 "training balance" score (sweet spot ≈ 0.8–1.3). */
export function loadBalanceScore(acwr: number | null): number | null {
  if (acwr == null) return null;
  if (acwr >= 0.8 && acwr <= 1.3) return 100;
  if (acwr < 0.8) return clamp(100 - (0.8 - acwr) * 70);
  return clamp(100 - (acwr - 1.3) * 90);
}

export interface ReadinessInput {
  recovery: number | null;
  hrv: number | null;
  hrvBaseline: number | null;
  rhr: number | null;
  rhrBaseline: number | null;
  acwr: number | null;
  /** 0-40ish penalty accumulated from body-signal flags (elevated RHR, etc.). */
  bodyPenalty: number;
}

/**
 * Blend WHOOP recovery, Strava load balance, and body-signal penalties into one
 * 0-100 readiness score. Components that are missing drop out and the remaining
 * weights renormalize, so the score degrades gracefully when a source is dark.
 */
export function computeReadiness(input: ReadinessInput): number | null {
  const parts: { weight: number; value: number }[] = [];

  const recoveryComponent = recoveryFromInputs(input);
  if (recoveryComponent != null) {
    parts.push({ weight: READINESS_WEIGHTS.recovery, value: recoveryComponent });
  }

  const load = loadBalanceScore(input.acwr);
  if (load != null) parts.push({ weight: READINESS_WEIGHTS.load, value: load });

  // Body component is always present: full marks minus accumulated penalties.
  const body = clamp(100 - input.bodyPenalty);
  parts.push({ weight: READINESS_WEIGHTS.body, value: body });

  if (parts.length === 0) return null;
  const totalWeight = parts.reduce((a, p) => a + p.weight, 0);
  if (totalWeight === 0) return null;
  const score = parts.reduce((a, p) => a + p.weight * p.value, 0) / totalWeight;
  return Math.round(clamp(score));
}

/** Recovery signal: WHOOP recovery if present, else inferred from HRV/RHR drift. */
function recoveryFromInputs(input: ReadinessInput): number | null {
  if (input.recovery != null) return input.recovery;
  let score = 50;
  let has = false;
  if (input.hrv != null && input.hrvBaseline != null && input.hrvBaseline > 0) {
    score += clamp(((input.hrv - input.hrvBaseline) / input.hrvBaseline) * 100, -30, 30);
    has = true;
  }
  if (input.rhr != null && input.rhrBaseline != null && input.rhrBaseline > 0) {
    score -= clamp(((input.rhr - input.rhrBaseline) / input.rhrBaseline) * 100, -30, 30);
    has = true;
  }
  return has ? clamp(score) : null;
}

/** Signed percent deviation from baseline, or null when either side is missing. */
export function pctVsBaseline(
  value: number | null,
  baseline: number | null,
): number | null {
  if (value == null || baseline == null || baseline === 0) return null;
  return ((value - baseline) / baseline) * 100;
}
