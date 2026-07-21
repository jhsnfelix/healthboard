"use client";
import { useState } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { SOURCE_META } from "@/lib/normalized/types";
import type { DerivedSeriesPoint } from "@/lib/queries/dashboard";

const WITHINGS = SOURCE_META.withings.accent;

/**
 * "Is the work paying off": smoothed weight (or body-fat) plotted over a faint
 * training-volume underlay, so a downward body trend can be read against the
 * training that (maybe) drove it — Withings × Strava.
 */
export function BodyVolumeChart({
  points,
}: {
  points: DerivedSeriesPoint[];
}) {
  const [metric, setMetric] = useState<"weight" | "fat">("weight");
  const rows = points.map((p) => ({
    date: p.date,
    value: metric === "weight" ? p.weightEwma : p.bodyFatEwma,
    load: p.trainingLoad ?? 0,
  }));
  const hasBody = rows.some((r) => r.value != null);
  const unit = metric === "weight" ? " kg" : "%";
  const label = metric === "weight" ? "Weight (smoothed)" : "Body fat (smoothed)";

  return (
    <div className="min-w-0 max-w-full">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="min-w-0 text-xs uppercase tracking-widest text-text-faint">
          Body vs. volume
        </span>
        <div className="flex shrink-0 overflow-hidden rounded-md border border-border">
          {(["weight", "fat"] as const).map((m) => (
            <button
              key={m}
              onClick={() => setMetric(m)}
              className={`cursor-pointer px-2 py-1 text-xs transition-colors sm:px-2.5 ${
                metric === m
                  ? "bg-panel-2 text-text"
                  : "text-text-dim hover:text-text"
              }`}
            >
              {m === "weight" ? "Weight" : "Fat"}
            </button>
          ))}
        </div>
      </div>

      {!hasBody ? (
        <p className="py-10 text-center text-sm text-text-dim sm:py-12">
          No body-composition history yet — connect Withings and sync.
        </p>
      ) : (
        <div className="chart-frame h-48 sm:h-56">
          <div className="absolute inset-0">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={rows}
                margin={{ top: 8, right: 4, bottom: 0, left: 0 }}
              >
                <defs>
                  <linearGradient id="volFill" x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="0%"
                      stopColor="var(--border-strong)"
                      stopOpacity={0.5}
                    />
                    <stop
                      offset="100%"
                      stopColor="var(--border-strong)"
                      stopOpacity={0}
                    />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
                <XAxis
                  dataKey="date"
                  tick={{ fill: "var(--text-faint)", fontSize: 10 }}
                  tickFormatter={(d: string) => d.slice(5)}
                  minTickGap={36}
                  stroke="var(--border-strong)"
                />
                <YAxis
                  yAxisId="body"
                  domain={["auto", "auto"]}
                  tick={{ fill: "var(--text-faint)", fontSize: 10 }}
                  stroke="var(--border-strong)"
                  width={32}
                />
                <YAxis
                  yAxisId="vol"
                  orientation="right"
                  hide
                  domain={[0, "auto"]}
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
                    if (Number.isNaN(num)) return ["—", name];
                    if (name === "load")
                      return [`${Math.round(num)} kJ`, "Load"];
                    return [`${num.toFixed(1)}${unit}`, label];
                  }}
                />
                <Area
                  yAxisId="vol"
                  type="monotone"
                  dataKey="load"
                  stroke="none"
                  fill="url(#volFill)"
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="body"
                  type="monotone"
                  dataKey="value"
                  stroke={WITHINGS}
                  strokeWidth={2}
                  dot={false}
                  connectNulls
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}
