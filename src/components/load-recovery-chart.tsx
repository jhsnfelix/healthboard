"use client";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DerivedSeriesPoint } from "@/lib/queries/dashboard";

const LOAD_COLOR = "#334155";
const RECOVERY_COLOR = "var(--good)";
const HRV_COLOR = "var(--accent)";

/**
 * The centerpiece cross-source visual: Strava training-load bars with the WHOOP
 * recovery line laid over them on a second axis. Seeing load rise while recovery
 * falls (or vice-versa) is the whole point — one chart, two sources, one story.
 */
export function LoadRecoveryChart({
  points,
}: {
  points: DerivedSeriesPoint[];
}) {
  const rows = points.map((p) => ({
    date: p.date,
    load: p.trainingLoad ?? 0,
    recovery: p.recovery,
    hrv: p.hrv,
  }));
  const hasLoad = rows.some((r) => r.load > 0);
  const hasRecovery = rows.some((r) => r.recovery != null);

  if (!hasLoad && !hasRecovery) {
    return (
      <p className="py-12 text-center text-sm text-text-dim sm:py-16">
        Connect Strava and WHOOP, then sync — this chart overlays training load
        with recovery.
      </p>
    );
  }

  return (
    <div className="min-w-0 max-w-full">
      <div className="chart-frame h-52 sm:h-64">
        <div className="absolute inset-0">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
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
                yAxisId="load"
                tick={{ fill: "var(--text-faint)", fontSize: 10 }}
                stroke="var(--border-strong)"
                width={32}
              />
              <YAxis
                yAxisId="recovery"
                orientation="right"
                domain={[0, 100]}
                tick={{ fill: "var(--text-faint)", fontSize: 10 }}
                stroke="var(--border-strong)"
                width={28}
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
                  const num = typeof value === "number" ? value : Number(value);
                  if (Number.isNaN(num)) return ["—", name];
                  if (name === "load") return [`${Math.round(num)} kJ`, "Load"];
                  if (name === "recovery")
                    return [`${Math.round(num)}%`, "Recovery"];
                  if (name === "hrv") return [`${Math.round(num)} ms`, "HRV"];
                  return [num, name];
                }}
              />
              <Bar
                yAxisId="load"
                dataKey="load"
                fill={LOAD_COLOR}
                radius={[2, 2, 0, 0]}
                isAnimationActive={false}
              />
              <Line
                yAxisId="recovery"
                type="monotone"
                dataKey="recovery"
                stroke={RECOVERY_COLOR}
                strokeWidth={2}
                dot={false}
                connectNulls
                isAnimationActive={false}
              />
              <Line
                yAxisId="recovery"
                type="monotone"
                dataKey="hrv"
                stroke={HRV_COLOR}
                strokeWidth={1.5}
                strokeDasharray="4 3"
                dot={false}
                connectNulls
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-text-dim">
        <Legend color={LOAD_COLOR} label="Training load" square />
        <Legend color="var(--good)" label="Recovery" />
        <Legend color="var(--accent)" label="HRV" dashed />
      </div>
    </div>
  );
}

function Legend({
  color,
  label,
  square = false,
  dashed = false,
}: {
  color: string;
  label: string;
  square?: boolean;
  dashed?: boolean;
}) {
  return (
    <span className="flex items-center gap-1.5">
      {square ? (
        <span
          className="inline-block h-2.5 w-2.5 rounded-sm"
          style={{ background: color }}
        />
      ) : (
        <span
          className="inline-block h-0.5 w-4"
          style={{
            background: dashed
              ? `repeating-linear-gradient(90deg, ${color} 0 4px, transparent 4px 7px)`
              : color,
          }}
        />
      )}
      {label}
    </span>
  );
}
