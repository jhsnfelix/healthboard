"use client";
import { useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  SOURCE_META,
  SOURCES,
  type Source,
} from "@/lib/normalized/types";
import type { TrendPoint } from "@/lib/queries/dashboard";
import { daysAgoMs } from "@/lib/format";

type MetricKey = "recovery" | "hrv" | "rhr" | "sleepHours" | "strain";

const METRICS: { key: MetricKey; label: string; unit: string; digits: number }[] =
  [
    { key: "recovery", label: "Recovery", unit: "%", digits: 0 },
    { key: "hrv", label: "HRV", unit: "ms", digits: 0 },
    { key: "rhr", label: "Resting HR", unit: "bpm", digits: 0 },
    { key: "sleepHours", label: "Sleep", unit: "h", digits: 1 },
    { key: "strain", label: "Strain", unit: "", digits: 1 },
  ];

type ChartRow = { date: string } & Partial<Record<Source, number | null>>;

/** Pivot per-source points into `{date, whoop, oura, strava}` rows. */
function buildRows(
  points: TrendPoint[],
  metric: MetricKey,
  sinceMs: number,
): { rows: ChartRow[]; sources: Source[] } {
  const byDate = new Map<string, ChartRow>();
  const present = new Set<Source>();
  for (const p of points) {
    if (new Date(`${p.date}T00:00:00Z`).getTime() < sinceMs) continue;
    const row = byDate.get(p.date) ?? { date: p.date };
    const v = p[metric];
    row[p.source] = v; // null stays null → Recharts renders a gap
    if (v != null) present.add(p.source);
    byDate.set(p.date, row);
  }
  const rows = [...byDate.values()].sort((a, b) =>
    a.date.localeCompare(b.date),
  );
  return { rows, sources: SOURCES.filter((s) => present.has(s)) };
}

export function TrendCharts({ points }: { points: TrendPoint[] }) {
  const [metric, setMetric] = useState<MetricKey>("recovery");
  const [days, setDays] = useState<30 | 90>(30);
  const meta = METRICS.find((m) => m.key === metric)!;

  const { rows, sources } = useMemo(() => {
    return buildRows(points, metric, daysAgoMs(days));
  }, [points, metric, days]);

  return (
    <section className="min-w-0 rounded-xl border border-border bg-panel p-4 sm:p-5">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <h2 className="text-xs uppercase tracking-widest text-text-faint">
          Trends
        </h2>
        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
          <div className="-mx-1 max-w-full overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <div className="flex w-max overflow-hidden rounded-md border border-border">
              {METRICS.map((m) => (
                <button
                  key={m.key}
                  onClick={() => setMetric(m.key)}
                  className={`cursor-pointer whitespace-nowrap px-2.5 py-1 text-xs transition-colors ${
                    metric === m.key
                      ? "bg-panel-2 text-text"
                      : "text-text-dim hover:text-text"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex w-fit overflow-hidden rounded-md border border-border">
            {([30, 90] as const).map((d) => (
              <button
                key={d}
                onClick={() => setDays(d)}
                className={`cursor-pointer px-2.5 py-1 text-xs transition-colors ${
                  days === d
                    ? "bg-panel-2 text-text"
                    : "text-text-dim hover:text-text"
                }`}
              >
                {d}d
              </button>
            ))}
          </div>
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="py-12 text-center text-sm text-text-dim sm:py-16">
          No trend data yet — sync a source to populate charts.
        </p>
      ) : (
        <>
          <div className="chart-frame h-52 w-full sm:h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={rows}
                margin={{ top: 8, right: 4, bottom: 0, left: 0 }}
              >
                <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
                <XAxis
                  dataKey="date"
                  tick={{ fill: "var(--text-faint)", fontSize: 10 }}
                  tickFormatter={(d: string) => d.slice(5)}
                  minTickGap={28}
                  stroke="var(--border-strong)"
                />
                <YAxis
                  tick={{ fill: "var(--text-faint)", fontSize: 10 }}
                  stroke="var(--border-strong)"
                  width={36}
                />
                <Tooltip
                  contentStyle={{
                    background: "var(--panel-2)",
                    border: "1px solid var(--border-strong)",
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                  labelStyle={{ color: "var(--text-dim)" }}
                  formatter={(value, name) => {
                    const num =
                      typeof value === "number" ? value : Number(value);
                    const label =
                      SOURCE_META[name as Source]?.label ?? String(name);
                    return [
                      Number.isNaN(num)
                        ? "—"
                        : `${num.toFixed(meta.digits)}${meta.unit}`,
                      label,
                    ];
                  }}
                />
                {sources.map((s) => (
                  <Line
                    key={s}
                    type="monotone"
                    dataKey={s}
                    stroke={SOURCE_META[s].accent}
                    strokeWidth={2}
                    dot={false}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 flex flex-wrap gap-4">
            {sources.map((s) => (
              <span
                key={s}
                className="flex items-center gap-1.5 text-xs text-text-dim"
              >
                <span
                  className="inline-block h-2 w-2 rounded-full"
                  style={{ background: SOURCE_META[s].accent }}
                />
                {SOURCE_META[s].label}
              </span>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
