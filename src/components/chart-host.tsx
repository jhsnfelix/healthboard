"use client";
import type { ReactElement } from "react";
import { ResponsiveContainer } from "recharts";

/**
 * Host for Recharts charts.
 *
 * Recharts 3 sizes charts via a zero-size inner div + overflow:visible. Any
 * ancestor with `overflow: hidden` will clip the chart to nothing. Pass a
 * numeric height so the container has real bounds without needing overflow clip.
 */
export function ChartHost({
  height,
  children,
}: {
  height: number;
  children: ReactElement;
}) {
  return (
    <div className="w-full min-w-0" style={{ height }}>
      <ResponsiveContainer width="100%" height={height} minWidth={0}>
        {children}
      </ResponsiveContainer>
    </div>
  );
}
