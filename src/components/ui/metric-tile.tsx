export type Direction = "up" | "down" | "flat";

/**
 * One metric readout in the briefing grid: mono uppercase label, a large
 * Satoshi tabular value with an optional small unit, and a mono delta line
 * that carries direction colour (cyan favourable / alert unfavourable / muted
 * flat). Presentation only — callers decide the direction and delta text.
 */
export function MetricTile({
  label,
  value,
  unit,
  delta,
  direction = "flat",
}: {
  label: string;
  value: string;
  unit?: string;
  delta?: string;
  direction?: Direction;
}) {
  const deltaColor =
    direction === "up"
      ? "text-cool"
      : direction === "down"
        ? "text-alert"
        : "text-muted";
  return (
    <div className="min-w-0 rounded-tile border border-line bg-surface px-3 py-3.5">
      <div className="mb-2.5 font-mono text-[9px] font-medium uppercase tracking-[0.12em] text-dim">
        {label}
      </div>
      <div className="tnum font-sans text-[25px] font-bold leading-none tracking-[-0.04em] text-text">
        {value}
        {unit ? (
          <small className="ml-0.5 text-xs font-medium tracking-normal text-muted">
            {unit}
          </small>
        ) : null}
      </div>
      {delta ? (
        <div className={`tnum mt-2 font-mono text-[10px] font-medium ${deltaColor}`}>
          {delta}
        </div>
      ) : null}
    </div>
  );
}
