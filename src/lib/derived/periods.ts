/**
 * Calendar-period bucketing for body-composition trends. Given a sparse series
 * of dated readings, roll them up into week/month/quarter/year buckets so the
 * UI can plot the *average* for each period (e.g. "this week's average weight")
 * rather than the noisy day-to-day line.
 *
 * Pure and deterministic: all math is in UTC, nulls are ignored when averaging,
 * and a period that contains only null readings still yields a bucket (count 0,
 * avg null) so gaps are visible instead of silently collapsed.
 */

export type Granularity = "week" | "month" | "quarter" | "year";

export interface SeriesPoint {
  date: string; // ISO date or datetime
  value: number | null;
}

export interface PeriodBucket {
  key: string; // sortable, e.g. "2026-W12" | "2026-03" | "2026-Q1" | "2026"
  label: string; // human label, e.g. "Mar 9" | "Mar 2026" | "Q1 2026" | "2026"
  start: string; // yyyy-mm-dd of the period's first day (UTC)
  count: number; // non-null readings in the period
  avg: number | null;
  min: number | null;
  max: number | null;
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** ISO-8601 week-numbering year + week (Monday start, week 1 holds Jan 4). */
function isoWeek(d: Date): { year: number; week: number } {
  const date = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
  );
  // Shift to the Thursday of the current week; its year is the ISO year.
  const dayNum = (date.getUTCDay() + 6) % 7; // Mon=0 … Sun=6
  date.setUTCDate(date.getUTCDate() - dayNum + 3);
  const isoYear = date.getUTCFullYear();
  const firstThursday = new Date(Date.UTC(isoYear, 0, 4));
  const firstDayNum = (firstThursday.getUTCDay() + 6) % 7;
  firstThursday.setUTCDate(firstThursday.getUTCDate() - firstDayNum + 3);
  const week =
    1 + Math.round((date.getTime() - firstThursday.getTime()) / (7 * 86_400_000));
  return { year: isoYear, week };
}

/** First calendar day (UTC) of the period containing `d`. */
export function periodStart(iso: string, g: Granularity): Date {
  const d = new Date(iso);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  switch (g) {
    case "week": {
      const dayNum = (d.getUTCDay() + 6) % 7; // Mon=0
      const start = new Date(
        Date.UTC(y, m, d.getUTCDate()),
      );
      start.setUTCDate(start.getUTCDate() - dayNum);
      return start;
    }
    case "month":
      return new Date(Date.UTC(y, m, 1));
    case "quarter":
      return new Date(Date.UTC(y, Math.floor(m / 3) * 3, 1));
    case "year":
      return new Date(Date.UTC(y, 0, 1));
  }
}

/** Sortable bucket key for the period containing `iso`. */
export function periodKey(iso: string, g: Granularity): string {
  const d = new Date(iso);
  switch (g) {
    case "week": {
      const { year, week } = isoWeek(d);
      return `${year}-W${pad2(week)}`;
    }
    case "month":
      return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}`;
    case "quarter":
      return `${d.getUTCFullYear()}-Q${Math.floor(d.getUTCMonth() / 3) + 1}`;
    case "year":
      return `${d.getUTCFullYear()}`;
  }
}

function periodLabel(start: Date, g: Granularity): string {
  const y = start.getUTCFullYear();
  const m = start.getUTCMonth();
  switch (g) {
    case "week":
      return `${MONTHS[m]} ${start.getUTCDate()}`;
    case "month":
      return `${MONTHS[m]} ${y}`;
    case "quarter":
      return `Q${Math.floor(m / 3) + 1} ${y}`;
    case "year":
      return `${y}`;
  }
}

function isoDate(d: Date): string {
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

/**
 * Bucket a dated series into calendar periods, ascending by start. Each period
 * that contains at least one reading gets a bucket; averaging ignores nulls, so
 * an all-null period yields `count: 0` and null stats.
 */
export function aggregate(
  points: SeriesPoint[],
  g: Granularity,
): PeriodBucket[] {
  const buckets = new Map<
    string,
    { start: Date; values: number[] }
  >();

  for (const p of points) {
    if (!p.date) continue;
    const key = periodKey(p.date, g);
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { start: periodStart(p.date, g), values: [] };
      buckets.set(key, bucket);
    }
    if (p.value != null && !Number.isNaN(p.value)) {
      bucket.values.push(p.value);
    }
  }

  return [...buckets.entries()]
    .sort((a, b) => a[1].start.getTime() - b[1].start.getTime())
    .map(([key, { start, values }]) => {
      const count = values.length;
      const avg =
        count > 0 ? values.reduce((s, v) => s + v, 0) / count : null;
      const min = count > 0 ? Math.min(...values) : null;
      const max = count > 0 ? Math.max(...values) : null;
      return {
        key,
        label: periodLabel(start, g),
        start: isoDate(start),
        count,
        avg,
        min,
        max,
      };
    });
}
