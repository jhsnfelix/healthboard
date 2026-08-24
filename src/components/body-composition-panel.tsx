"use client";
import { useMemo, useState } from "react";
import {
  CartesianGrid,
  ComposedChart,
  Line,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { SOURCE_META } from "@/lib/normalized/types";
import type {
  BodyTrendPoint,
  CircumferencePoint,
} from "@/lib/queries/dashboard";
import {
  aggregate,
  type Granularity,
  type PeriodBucket,
  type SeriesPoint,
} from "@/lib/derived/periods";
import { ChartHost } from "@/components/chart-host";
import { fmtNum } from "@/lib/format";

const ACCENT = SOURCE_META.withings.accent;

const GRANULARITIES: { key: Granularity; label: string }[] = [
  { key: "week", label: "Week" },
  { key: "month", label: "Month" },
  { key: "quarter", label: "Quarter" },
  { key: "year", label: "Year" },
];

interface MetricConfig {
  key: string;
  label: string;
  unit: string;
  digits: number;
  extract: (
    body: BodyTrendPoint[],
    circ: CircumferencePoint[],
  ) => SeriesPoint[];
}

function body(
  key: keyof BodyTrendPoint,
): (b: BodyTrendPoint[], c: CircumferencePoint[]) => SeriesPoint[] {
  return (b) =>
    b.map((p) => ({ date: p.date, value: p[key] as number | null }));
}

function circ(
  key: keyof CircumferencePoint,
): (b: BodyTrendPoint[], c: CircumferencePoint[]) => SeriesPoint[] {
  return (_b, c) =>
    c.map((p) => ({ date: p.date, value: p[key] as number | null }));
}

const METRICS: MetricConfig[] = [
  { key: "weight", label: "Weight", unit: " kg", digits: 1, extract: body("weightKg") },
  { key: "fat", label: "Body fat", unit: "%", digits: 1, extract: body("fatRatioPct") },
  { key: "muscle", label: "Muscle", unit: "%", digits: 1, extract: body("muscleRatioPct") },
  { key: "visceral", label: "Visceral fat", unit: "", digits: 1, extract: body("visceralFat") },
  { key: "bmi", label: "BMI", unit: "", digits: 1, extract: body("bmi") },
  { key: "waist", label: "Waist", unit: " cm", digits: 1, extract: circ("waistCm") },
  { key: "chest", label: "Chest", unit: " cm", digits: 1, extract: circ("chestCm") },
  { key: "hips", label: "Hips", unit: " cm", digits: 1, extract: circ("hipsCm") },
  { key: "arm", label: "Arm (R)", unit: " cm", digits: 1, extract: circ("rightArmCm") },
  { key: "thigh", label: "Thigh (R)", unit: " cm", digits: 1, extract: circ("rightThighCm") },
];

interface ChartRow {
  t: number;
  raw?: number;
  avg?: number;
}

function buildRows(points: SeriesPoint[], buckets: PeriodBucket[]): ChartRow[] {
  const rows: ChartRow[] = [];
  for (const p of points) {
    if (p.value != null) rows.push({ t: new Date(p.date).getTime(), raw: p.value });
  }
  for (const b of buckets) {
    if (b.avg != null) {
      rows.push({ t: new Date(`${b.start}T00:00:00Z`).getTime(), avg: b.avg });
    }
  }
  return rows.sort((a, z) => a.t - z.t);
}

function tickFmt(gran: Granularity): (t: number) => string {
  const opts: Intl.DateTimeFormatOptions =
    gran === "quarter" || gran === "year"
      ? { month: "short", year: "2-digit" }
      : { month: "short", day: "numeric" };
  return (t: number) => new Date(t).toLocaleDateString(undefined, opts);
}

/** One stacked metric row: current period average, delta vs the prior period,
 * and a compact chart of raw readings (faint dots) under the average line. */
function MetricRow({
  cfg,
  gran,
  bodyPoints,
  circPoints,
}: {
  cfg: MetricConfig;
  gran: Granularity;
  bodyPoints: BodyTrendPoint[];
  circPoints: CircumferencePoint[];
}) {
  const points = useMemo(
    () => cfg.extract(bodyPoints, circPoints),
    [cfg, bodyPoints, circPoints],
  );
  const buckets = useMemo(() => aggregate(points, gran), [points, gran]);

  const withAvg = buckets.filter((b) => b.avg != null);
  const current = withAvg[withAvg.length - 1];
  if (!current) return null; // metric has no data — hide it
  const prev = withAvg[withAvg.length - 2];
  const delta =
    current.avg != null && prev?.avg != null ? current.avg - prev.avg : null;

  const rows = buildRows(points, buckets);

  return (
    <div className="min-w-0">
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <span className="text-xs uppercase tracking-widest text-text-faint">
          {cfg.label}
        </span>
        <span className="flex items-baseline gap-2">
          <span className="tnum font-mono text-sm font-semibold text-text">
            {fmtNum(current.avg, cfg.digits)}
            {cfg.unit}
          </span>
          {delta != null && Math.abs(delta) >= Math.pow(10, -cfg.digits) ? (
            <span className="tnum font-mono text-[10.5px] text-text-dim">
              {delta > 0 ? "+" : "−"}
              {fmtNum(Math.abs(delta), cfg.digits)}
            </span>
          ) : null}
        </span>
      </div>
      <ChartHost height={96}>
        <ComposedChart data={rows} margin={{ top: 6, right: 6, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
          <XAxis
            dataKey="t"
            type="number"
            scale="time"
            domain={["dataMin", "dataMax"]}
            tick={{ fill: "var(--text-faint)", fontSize: 10 }}
            tickFormatter={tickFmt(gran)}
            minTickGap={40}
            stroke="var(--border-strong)"
          />
          <YAxis
            tick={{ fill: "var(--text-faint)", fontSize: 10 }}
            stroke="var(--border-strong)"
            width={32}
            domain={["auto", "auto"]}
          />
          <Tooltip
            contentStyle={{
              background: "var(--panel-2)",
              border: "1px solid var(--border-strong)",
              borderRadius: 8,
              fontSize: 12,
            }}
            labelStyle={{ color: "var(--text-dim)" }}
            labelFormatter={(t) =>
              new Date(Number(t)).toLocaleDateString(undefined, {
                year: "numeric",
                month: "short",
                day: "numeric",
              })
            }
            formatter={(value, name) => {
              const num = typeof value === "number" ? value : Number(value);
              if (Number.isNaN(num)) return ["—", name as string];
              return [
                `${num.toFixed(cfg.digits)}${cfg.unit}`,
                name === "avg" ? `${cfg.label} avg` : cfg.label,
              ];
            }}
          />
          <Scatter dataKey="raw" fill={ACCENT} fillOpacity={0.25} isAnimationActive={false} />
          <Line
            type="monotone"
            dataKey="avg"
            stroke={ACCENT}
            strokeWidth={2}
            dot={{ r: 2.5, fill: ACCENT }}
            connectNulls
            isAnimationActive={false}
          />
        </ComposedChart>
      </ChartHost>
    </div>
  );
}

/**
 * Body-composition trend panel. One shared period selector (week / month /
 * quarter / year) drives a stacked column of compact metric charts, each
 * overlaying the raw weigh-ins with a bold period-average line — so a noisy
 * daily weight resolves into "this week's average is X".
 */
export function BodyCompositionPanel({
  body: bodyPoints,
  circumference,
}: {
  body: BodyTrendPoint[];
  circumference: CircumferencePoint[];
}) {
  const [gran, setGran] = useState<Granularity>("week");

  return (
    <div className="min-w-0 max-w-full">
      <div className="mb-4 flex flex-col gap-2">
        <span className="text-xs uppercase tracking-widest text-text-faint">
          Trend · average
        </span>
        <div className="flex flex-wrap gap-1.5">
          {GRANULARITIES.map((g) => (
            <button
              key={g.key}
              onClick={() => setGran(g.key)}
              className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs transition-colors ${
                gran === g.key
                  ? "border-border-strong bg-panel-2 text-text"
                  : "border-border text-text-dim hover:text-text"
              }`}
            >
              {g.label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-5">
        {METRICS.map((cfg) => (
          <MetricRow
            key={cfg.key}
            cfg={cfg}
            gran={gran}
            bodyPoints={bodyPoints}
            circPoints={circumference}
          />
        ))}
      </div>
    </div>
  );
}
