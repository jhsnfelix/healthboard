/** A single labelled metric readout with tabular numerals. */
export function Metric({
  label,
  value,
  unit,
  hint,
  emphasis = false,
}: {
  label: string;
  value: string;
  unit?: string;
  hint?: string;
  emphasis?: boolean;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-[11px] uppercase tracking-wide text-text-faint">
        {label}
      </span>
      <span
        className={`tnum font-mono leading-none ${
          emphasis ? "text-2xl font-semibold" : "text-lg"
        } text-text`}
      >
        {value}
        {unit ? (
          <span className="ml-1 text-xs font-normal text-text-dim">{unit}</span>
        ) : null}
      </span>
      {hint ? <span className="text-[10px] text-text-faint">{hint}</span> : null}
    </div>
  );
}
