"use client";
import { useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { SOURCE_META } from "@/lib/normalized/types";
import type { BodyTrendPoint } from "@/lib/queries/dashboard";

type MetricKey = "weightKg" | "fatRatioPct" | "muscleMassKg" | "fatMassKg";

const METRICS: {
  key: MetricKey;
  label: string;
  short: string;
  unit: string;
  digits: number;
}[] = [
  { key: "weightKg", label: "Weight", short: "Wt", unit: " kg", digits: 1 },
  { key: "fatRatioPct", label: "Body fat", short: "Fat%", unit: "%", digits: 1 },
  { key: "muscleMassKg", label: "Muscle", short: "Musc", unit: " kg", digits: 1 },
  { key: "fatMassKg", label: "Fat mass", short: "Fat", unit: " kg", digits: 1 },
];

const ACCENT = SOURCE_META.withings.accent;

/** Weight/fat/muscle trend for Withings measurements. Gaps stay gaps. */
export function BodyTrendChart({ points }: { points: BodyTrendPoint[] }) {
  const [metric, setMetric] = useState<MetricKey>("weightKg");
  const meta = METRICS.find((m) => m.key === metric)!;

  const rows = points.map((p) => ({
    date: p.date.slice(0, 10),
    value: p[metric],
  }));

  const hasData = rows.some((r) => r.value != null);

  return (
    <div className="min-w-0 max-w-full">
      <div className="mb-3 flex flex-col gap-2">
        <span className="text-xs uppercase tracking-widest text-text-faint">
          Trend
        </span>
        <div className="flex flex-wrap gap-1.5">
          {METRICS.map((m) => (
            <button
              key={m.key}
              onClick={() => setMetric(m.key)}
              className={`cursor-pointer rounded-md border px-2 py-1 text-xs transition-colors ${
                metric === m.key
                  ? "border-border-strong bg-panel-2 text-text"
                  : "border-border text-text-dim hover:text-text"
              }`}
            >
              <span className="sm:hidden">{m.short}</span>
              <span className="hidden sm:inline">{m.label}</span>
            </button>
          ))}
        </div>
      </div>

      {!hasData ? (
        <p className="py-10 text-center text-sm text-text-dim sm:py-12">
          No {meta.label.toLowerCase()} history yet.
        </p>
      ) : (
        <div className="chart-frame h-44 sm:h-48">
          <div className="absolute inset-0">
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
                  minTickGap={36}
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
                  formatter={(value) => {
                    const num =
                      typeof value === "number" ? value : Number(value);
                    return [
                      Number.isNaN(num)
                        ? "—"
                        : `${num.toFixed(meta.digits)}${meta.unit}`,
                      meta.label,
                    ];
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="value"
                  stroke={ACCENT}
                  strokeWidth={2}
                  dot={false}
                  connectNulls
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}
