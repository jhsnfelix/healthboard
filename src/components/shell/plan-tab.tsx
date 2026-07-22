"use client";
import type { PlanSession, TrainingPlanVersionRow } from "@/lib/db/types";
import { openCoach } from "@/components/coach-open";
import { Button } from "@/components/ui";

const INTENSITY_STYLE: Record<PlanSession["intensity"], string> = {
  hard: "text-alert",
  moderate: "text-accent",
  easy: "text-cool",
  rest: "text-dim",
};

/**
 * The active training plan (read-only). Sessions come from the coach-approved
 * active version; changes only ever happen through the Coach chat, so an empty
 * plan nudges the user there rather than offering an editor here.
 */
export function PlanTab({ version }: { version: TrainingPlanVersionRow | null }) {
  const sessions = version?.sessions ?? [];

  return (
    <div className="space-y-4 pt-2">
      <h1 className="mb-1 px-0.5 font-sans text-[22px] font-black tracking-[-0.02em] text-text">
        Plan
      </h1>

      {sessions.length === 0 ? (
        <div className="rounded-card border border-line bg-surface p-6 text-center">
          <p className="font-sans text-sm text-muted">
            No active plan yet. Ask the coach to build one around your recovery
            and training load — you approve every change.
          </p>
          <div className="mx-auto mt-4 max-w-[220px]">
            <Button variant="primary" onClick={() => openCoach()}>
              Talk to coach
            </Button>
          </div>
        </div>
      ) : (
        <>
          {version?.note ? (
            <p className="px-0.5 font-sans text-[13px] leading-relaxed text-muted">
              {version.note}
            </p>
          ) : null}
          <div className="space-y-2">
            {sessions.map((s, i) => (
              <div
                key={`${s.day}-${i}`}
                className="flex items-center gap-3 rounded-tile border border-line bg-surface px-3.5 py-3.5"
              >
                <span className="w-10 shrink-0 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-dim">
                  {s.day.slice(0, 3)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-sans text-sm font-bold capitalize tracking-[-0.01em] text-text">
                    {s.sport_family.replace(/_/g, " ")}
                    {s.duration_min ? (
                      <span className="tnum ml-1.5 font-mono text-[11px] font-medium text-dim">
                        {s.duration_min}m
                      </span>
                    ) : null}
                  </div>
                  {s.notes ? (
                    <div className="mt-0.5 font-sans text-[12px] text-muted">
                      {s.notes}
                    </div>
                  ) : null}
                </div>
                <span
                  className={`shrink-0 font-mono text-[10px] font-medium uppercase tracking-[0.1em] ${INTENSITY_STYLE[s.intensity]}`}
                >
                  {s.intensity}
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
