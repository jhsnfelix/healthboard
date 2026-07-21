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
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="text-[10px] uppercase tracking-wide text-text-faint sm:text-[11px]">
        {label}
      </span>
      <span
        className={`tnum font-mono leading-none ${
          emphasis ? "text-xl font-semibold sm:text-2xl" : "text-base sm:text-lg"
        } text-text`}
      >
        {value}
        {unit ? (
          <span className="ml-1 text-[11px] font-normal text-text-dim sm:text-xs">
            {unit}
          </span>
        ) : null}
      </span>
      {hint ? <span className="text-[10px] text-text-faint">{hint}</span> : null}
    </div>
  );
}
