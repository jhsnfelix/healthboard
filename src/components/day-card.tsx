import Link from "next/link";
import { isSource, type Source } from "@/lib/normalized/types";
import type { DailySummaryRow } from "@/lib/db/types";
import { SourceBadge } from "@/components/source-badge";
import { RecoveryGauge } from "@/components/recovery-gauge";
import { Metric } from "@/components/metric";
import {
  fmtDate,
  fmtDurationHM,
  fmtInt,
  fmtNum,
  isStale,
  relativeTime,
} from "@/lib/format";

/** One source's contribution to the day, as its own panel with a badge. */
function SourcePanel({
  row,
  lastSyncAt,
}: {
  row: DailySummaryRow;
  lastSyncAt: string | null;
}) {
  const source = row.source as Source;
  const stale = isStale(lastSyncAt);

  return (
    <div className="flex min-w-0 flex-col gap-4 rounded-lg border border-border bg-panel-2 p-3 sm:p-4">
      <div className="flex items-center justify-between gap-2">
        <SourceBadge source={source} />
        {stale ? (
          <span className="shrink-0 rounded bg-warn/10 px-1.5 py-0.5 text-[10px] font-medium text-warn">
            stale · {relativeTime(lastSyncAt)}
          </span>
        ) : null}
      </div>

      <div className="flex min-w-0 items-center gap-3 sm:gap-4">
        <div className="shrink-0">
          <RecoveryGauge
            score={row.recovery_score}
            pending={row.score_pending}
            size={80}
          />
        </div>
        <div className="grid min-w-0 flex-1 grid-cols-2 gap-x-3 gap-y-3 sm:gap-x-4">
          <Metric label="HRV" value={fmtNum(row.hrv_ms, 0)} unit="ms" />
          <Metric label="RHR" value={fmtInt(row.resting_hr)} unit="bpm" />
          <Metric label="Sleep" value={fmtDurationHM(row.sleep_duration_sec)} />
          <Metric label="Strain" value={fmtNum(row.strain, 1)} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 border-t border-border pt-3 sm:grid-cols-4">
        <Metric label="Deep" value={fmtDurationHM(row.sleep_deep_sec)} />
        <Metric label="REM" value={fmtDurationHM(row.sleep_rem_sec)} />
        <Metric label="Light" value={fmtDurationHM(row.sleep_light_sec)} />
        <Metric
          label="Effic."
          value={
            row.sleep_efficiency_pct != null
              ? `${fmtNum(row.sleep_efficiency_pct, 0)}%`
              : "—"
          }
        />
      </div>
    </div>
  );
}

/**
 * The visual centerpiece: today's unified day card. Each source is shown side
 * by side (never averaged) with a badge; the source with sleep-stage data is
 * ordered first so its detail is prominent.
 */
export function DayCard({
  date,
  summaries,
  lastSyncBySource,
  label = "Today",
  showDetailLink = true,
}: {
  date: string;
  summaries: DailySummaryRow[];
  lastSyncBySource: Partial<Record<Source, string | null>>;
  label?: string;
  showDetailLink?: boolean;
}) {
  const ordered = [...summaries]
    .filter((s) => isSource(s.source))
    .sort((a, b) => sleepScore(b) - sleepScore(a));

  return (
    <section className="fade-in min-w-0 rounded-xl border border-border-strong bg-panel p-4 sm:p-5">
      <header className="mb-4 flex items-baseline justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xs uppercase tracking-widest text-text-faint">
            {label}
          </h2>
          <p className="tnum font-mono text-lg text-text">{fmtDate(date)}</p>
        </div>
        {showDetailLink ? (
          <Link
            href={`/day/${date}`}
            className="shrink-0 cursor-pointer rounded border border-border px-2.5 py-1.5 text-xs text-text-dim transition-colors hover:border-border-strong hover:text-text sm:px-3"
          >
            Day detail →
          </Link>
        ) : null}
      </header>

      {ordered.length === 0 ? (
        <p className="py-8 text-center text-sm text-text-dim">
          No data for this day yet. Connect a source and sync.
        </p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {ordered.map((row) => (
            <SourcePanel
              key={`${row.source}-${row.summary_date}`}
              row={row}
              lastSyncAt={lastSyncBySource[row.source as Source] ?? null}
            />
          ))}
        </div>
      )}
    </section>
  );
}

/** Sources with more sleep-stage detail sort first. */
function sleepScore(r: DailySummaryRow): number {
  return (
    (r.sleep_deep_sec != null ? 1 : 0) +
    (r.sleep_rem_sec != null ? 1 : 0) +
    (r.sleep_light_sec != null ? 1 : 0)
  );
}
