import Link from "next/link";
import { readinessBand } from "@/lib/normalized/types";
import type { RecentDay } from "@/lib/queries/dashboard";
import { SourceBadge } from "@/components/source-badge";
import { BAND_COLOR, fmtDate } from "@/lib/format";

export function HistoryRail({ days }: { days: RecentDay[] }) {
  return (
    <section className="min-w-0 rounded-xl border border-border bg-panel p-4 sm:p-5">
      <h2 className="mb-3 text-xs uppercase tracking-widest text-text-faint">
        History
      </h2>
      {days.length === 0 ? (
        <p className="py-6 text-center text-sm text-text-dim">No history yet.</p>
      ) : (
        <div className="flex flex-col divide-y divide-border">
          {days.map((d) => (
            <Link
              key={d.date}
              href={`/day/${d.date}`}
              className="group flex cursor-pointer items-center justify-between gap-3 py-2.5 transition-colors first:pt-0 last:pb-0"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className="h-8 w-1 shrink-0 rounded-full"
                  style={{ background: BAND_COLOR[readinessBand(d.bestRecovery)] }}
                  aria-hidden
                />
                <div className="flex min-w-0 flex-col">
                  <span className="text-sm text-text group-hover:text-accent">
                    {fmtDate(d.date)}
                  </span>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {d.sources.map((s) => (
                      <SourceBadge key={s} source={s} size="xs" />
                    ))}
                  </div>
                </div>
              </div>
              <span className="tnum shrink-0 font-mono text-lg text-text-dim">
                {d.bestRecovery ?? "—"}
              </span>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
