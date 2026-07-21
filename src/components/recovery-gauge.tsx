import { readinessBand } from "@/lib/normalized/types";
import { BAND_COLOR, BAND_LABEL } from "@/lib/format";

/** Circular recovery/readiness gauge with traffic-light color semantics. */
export function RecoveryGauge({
  score,
  size = 96,
  pending = false,
}: {
  score: number | null;
  size?: number;
  pending?: boolean;
}) {
  const band = readinessBand(score);
  const color = BAND_COLOR[band];
  const stroke = size < 80 ? 6 : 8;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = score == null ? 0 : Math.max(0, Math.min(100, score)) / 100;
  const dash = c * pct;
  const valueClass =
    size < 80 ? "text-xl" : size < 96 ? "text-2xl" : "text-2xl";

  return (
    <div
      className="relative inline-flex items-center justify-center"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`Recovery ${score ?? "unknown"} — ${BAND_LABEL[band]}`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--border)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${dash} ${c - dash}`}
          style={{ transition: "stroke-dasharray 300ms ease-out" }}
        />
      </svg>
      <div className="absolute flex flex-col items-center">
        <span
          className={`tnum font-mono font-semibold ${valueClass}`}
          style={{ color }}
        >
          {score == null ? "—" : Math.round(score)}
        </span>
        <span className="text-[9px] uppercase tracking-wide text-text-faint sm:text-[10px]">
          {pending ? "pending" : BAND_LABEL[band]}
        </span>
      </div>
    </div>
  );
}
