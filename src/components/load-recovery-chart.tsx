"use client";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DerivedSeriesPoint } from "@/lib/queries/dashboard";
import { ChartHost } from "@/components/chart-host";

const LOAD_COLOR = "var(--strava)";
const RECOVERY_COLOR = "var(--cool)";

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
  }));
  const hasLoad = rows.some((r) => r.load > 0);
  const hasRecovery = rows.some((r) => r.recovery != null);

  if (!hasLoad && !hasRecovery) {
    return (
      <p className="py-12 text-center font-sans text-sm text-muted sm:py-16">
        Connect Strava and WHOOP, then sync — this chart overlays training load
        with recovery.
      </p>
    );
  }

  return (
    <div
      className="min-w-0 max-w-full"
      role="img"
      aria-label="Training load bars with the recovery line overlaid, last 90 days"
    >
      <div className="mb-3.5 flex gap-[15px]">
        <Legend color={LOAD_COLOR} label="Training load" square />
        <Legend color={RECOVERY_COLOR} label="Recovery" />
      </div>
      <ChartHost height={140}>
        <ComposedChart data={rows} margin={{ top: 8, right: 6, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--line)" strokeDasharray="2 5" vertical={false} />
          <XAxis
            dataKey="date"
            tick={{ fill: "var(--dim)", fontSize: 9.5, fontFamily: "var(--font-mono)" }}
            tickFormatter={(d: string) => d.slice(5).replace("-", "/")}
            minTickGap={44}
            axisLine={{ stroke: "var(--line)" }}
            tickLine={false}
          />
          <YAxis yAxisId="load" hide />
          <YAxis yAxisId="recovery" orientation="right" domain={[0, 100]} hide />
          <Tooltip
            cursor={{ fill: "rgba(255,255,255,0.04)" }}
            contentStyle={{
              background: "var(--surface-2)",
              border: "1px solid var(--line)",
              borderRadius: 10,
              fontSize: 12,
            }}
            labelStyle={{ color: "var(--muted)" }}
            formatter={(value, name) => {
              const num = typeof value === "number" ? value : Number(value);
              if (Number.isNaN(num)) return ["—", name];
              if (name === "load") return [`${Math.round(num)} kJ`, "Load"];
              if (name === "recovery") return [`${Math.round(num)}%`, "Recovery"];
              return [num, name];
            }}
          />
          <Bar
            yAxisId="load"
            dataKey="load"
            fill={LOAD_COLOR}
            fillOpacity={0.58}
            radius={[2.5, 2.5, 0, 0]}
            isAnimationActive={false}
          />
          <Line
            yAxisId="recovery"
            type="monotone"
            dataKey="recovery"
            stroke={RECOVERY_COLOR}
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
            dot={false}
            activeDot={{ r: 4, fill: RECOVERY_COLOR }}
            connectNulls
            isAnimationActive={false}
          />
        </ComposedChart>
      </ChartHost>
    </div>
  );
}

function Legend({
  color,
  label,
  square = false,
}: {
  color: string;
  label: string;
  square?: boolean;
}) {
  return (
    <span className="flex items-center gap-[7px] font-mono text-[10px] font-medium tracking-[0.05em] text-muted">
      <span
        className={`inline-block h-[9px] w-[9px] ${square ? "rounded-[2px]" : "rounded-full"}`}
        style={{ background: color }}
      />
      {label}
    </span>
  );
}
