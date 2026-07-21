import { Activity as ActivityIcon, Copy } from "lucide-react";
import { isSource, type Source } from "@/lib/normalized/types";
import type { ActivityRow } from "@/lib/db/types";
import { SourceBadge } from "@/components/source-badge";
import {
  fmtDistanceKm,
  fmtDurationHM,
  fmtInt,
  fmtNum,
  fmtTime,
} from "@/lib/format";

function ActivityLine({ a }: { a: ActivityRow }) {
  const source = a.source as Source;
  const dateStr = new Date(
    new Date(a.start_time).getTime() + (a.tz_offset_minutes ?? 0) * 60_000,
  )
    .toISOString()
    .slice(0, 10);

  return (
    <div className="flex min-w-0 items-start gap-3 py-3 sm:items-center sm:gap-4">
      <div className="hidden w-24 shrink-0 flex-col sm:flex">
        <span className="tnum font-mono text-xs text-text-dim">{dateStr}</span>
        <span className="tnum font-mono text-[11px] text-text-faint">
          {fmtTime(a.start_time, a.tz_offset_minutes)}
        </span>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="truncate text-sm font-medium capitalize text-text">
            {a.sport_type?.replace(/_/g, " ") ?? "workout"}
          </span>
          <SourceBadge source={source} size="xs" />
          {a.is_duplicate ? (
            <span
              className="inline-flex items-center gap-1 rounded bg-panel-2 px-1.5 py-0.5 text-[10px] text-text-faint"
              title="Duplicate of a higher-priority source"
            >
              <Copy size={10} /> dup
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-text-dim sm:gap-x-4">
          <span className="tnum sm:hidden">{dateStr}</span>
          <span className="tnum">{fmtDurationHM(a.duration_sec)}</span>
          {a.distance_m != null ? (
            <span className="tnum">{fmtDistanceKm(a.distance_m)}</span>
          ) : null}
          {a.avg_hr != null ? (
            <span className="tnum">{fmtInt(a.avg_hr)} bpm avg</span>
          ) : null}
          {a.calories_kcal != null ? (
            <span className="tnum">{fmtInt(a.calories_kcal)} kcal</span>
          ) : null}
          {a.strain != null ? (
            <span className="tnum">strain {fmtNum(a.strain, 1)}</span>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function ActivityFeed({
  activities,
  title = "Activity",
}: {
  activities: ActivityRow[];
  title?: string;
}) {
  return (
    <section className="min-w-0 rounded-xl border border-border bg-panel p-4 sm:p-5">
      <div className="mb-2 flex items-center gap-2">
        <ActivityIcon size={14} className="text-text-faint" />
        <h2 className="text-xs uppercase tracking-widest text-text-faint">
          {title}
        </h2>
      </div>
      {activities.length === 0 ? (
        <p className="py-8 text-center text-sm text-text-dim">
          No activities yet.
        </p>
      ) : (
        <div className="flex flex-col divide-y divide-border">
          {activities
            .filter((a) => isSource(a.source))
            .map((a) => (
              <ActivityLine key={`${a.source}-${a.source_id}`} a={a} />
            ))}
        </div>
      )}
    </section>
  );
}
