import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Sparkles,
  TrendingDown,
} from "lucide-react";
import type {
  DerivedDailyRow,
  DerivedFlag,
  EvidenceTier,
} from "@/lib/db/types";
import type { DerivedSeriesPoint } from "@/lib/queries/dashboard";
import { RecoveryGauge } from "@/components/recovery-gauge";
import { LoadRecoveryChart } from "@/components/load-recovery-chart";
import { BodyVolumeChart } from "@/components/body-volume-chart";
import { fmtDate, fmtNum } from "@/lib/format";

/** One status-band number expressed against its rolling personal baseline. */
function StatVsBaseline({
  label,
  value,
  baseline,
  unit,
  digits = 0,
  higherIsBetter = true,
}: {
  label: string;
  value: number | null;
  baseline: number | null;
  unit?: string;
  digits?: number;
  higherIsBetter?: boolean;
}) {
  const pct =
    value != null && baseline != null && baseline !== 0
      ? ((value - baseline) / baseline) * 100
      : null;
  const up = pct != null && pct > 0;
  const meaningful = pct != null && Math.abs(pct) >= 1;
  const good = pct == null ? false : up === higherIsBetter;
  const color = !meaningful
    ? "text-text-faint"
    : good
      ? "text-good"
      : "text-bad";

  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-border bg-panel-2 p-2.5 sm:p-3">
      <span className="text-[10px] uppercase tracking-wide text-text-faint sm:text-[11px]">
        {label}
      </span>
      <span className="tnum font-mono text-lg leading-none text-text sm:text-xl">
        {value == null ? "—" : fmtNum(value, digits)}
        {unit ? (
          <span className="ml-1 text-[11px] font-normal text-text-dim sm:text-xs">
            {unit}
          </span>
        ) : null}
      </span>
      <span className={`flex items-center gap-0.5 text-[10px] sm:text-[11px] ${color}`}>
        {meaningful ? (
          <>
            {up ? <ArrowUp size={11} /> : <ArrowDown size={11} />}
            {Math.abs(pct).toFixed(0)}% vs normal
          </>
        ) : baseline == null ? (
          "baseline building"
        ) : (
          "at your normal"
        )}
      </span>
    </div>
  );
}

/** Load ratio has an ideal band (≈1.0), not a baseline — render it distinctly. */
function LoadRatioStat({ acwr }: { acwr: number | null }) {
  const label =
    acwr == null
      ? "building"
      : acwr > 1.5
        ? "spiking"
        : acwr > 1.3
          ? "climbing"
          : acwr >= 0.8
            ? "balanced"
            : "easing";
  const color =
    acwr == null
      ? "text-text-faint"
      : acwr > 1.5
        ? "text-bad"
        : acwr > 1.3
          ? "text-warn"
          : acwr >= 0.8
            ? "text-good"
            : "text-text-dim";
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-border bg-panel-2 p-2.5 sm:p-3">
      <span className="text-[10px] uppercase tracking-wide text-text-faint sm:text-[11px]">
        Load ratio
      </span>
      <span className="tnum font-mono text-lg leading-none text-text sm:text-xl">
        {acwr == null ? "—" : acwr.toFixed(2)}
      </span>
      <span className={`text-[10px] sm:text-[11px] ${color}`}>{label}</span>
    </div>
  );
}

function FlagRow({ flag }: { flag: DerivedFlag }) {
  const Icon =
    flag.severity === "alert"
      ? AlertTriangle
      : flag.severity === "warn"
        ? TrendingDown
        : CheckCircle2;
  const color =
    flag.severity === "alert"
      ? "text-bad"
      : flag.severity === "warn"
        ? "text-warn"
        : "text-good";
  return (
    <li className="flex items-start gap-2 text-sm text-text-dim">
      <Icon size={15} className={`mt-0.5 shrink-0 ${color}`} />
      <span className="min-w-0">{flag.message}</span>
    </li>
  );
}

/**
 * The morning report. Replaces the source-organized widget grid as the landing
 * view: a synthesized headline, a status band where every number is shown vs.
 * the user's own baseline, the load-vs-recovery overlay, a body-vs-volume trend,
 * and auto-detected flags/patterns. All of it is precomputed at sync time.
 */
export function DailyBriefing({
  briefing,
  series,
  calendarToday,
  coachNote,
}: {
  briefing: DerivedDailyRow | null;
  series: DerivedSeriesPoint[];
  /** UTC calendar date `YYYY-MM-DD` for "is this briefing for today?" */
  calendarToday?: string;
  /** Short generated coach's note for the briefing day, if any. */
  coachNote?: { note: string | null; evidence_tier: EvidenceTier | null } | null;
}) {
  if (!briefing) {
    return (
      <section className="fade-in rounded-xl border border-border-strong bg-panel p-4 sm:p-6">
        <h2 className="mb-2 text-xs uppercase tracking-widest text-text-faint">
          Daily briefing
        </h2>
        <p className="text-sm text-text-dim">
          Connect a source and sync — your briefing synthesizes recovery,
          training load, and body trends into one daily read.
        </p>
      </section>
    );
  }

  const flags = briefing.flags ?? [];
  const insights = briefing.insights ?? [];
  const behindToday =
    calendarToday != null && briefing.day < calendarToday;

  return (
    <section className="fade-in min-w-0 max-w-full space-y-4 rounded-xl border border-border-strong bg-panel p-4 sm:space-y-5 sm:p-6">
      <header className="flex min-w-0 items-start gap-3 sm:items-center sm:gap-4">
        <div className="shrink-0 sm:hidden">
          <RecoveryGauge score={briefing.readiness} size={72} />
        </div>
        <div className="hidden shrink-0 sm:block">
          <RecoveryGauge score={briefing.readiness} size={88} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex min-w-0 flex-wrap items-center gap-2">
            <Sparkles size={13} className="shrink-0 text-accent" />
            <h2 className="truncate text-[11px] uppercase tracking-widest text-text-faint sm:text-xs">
              Daily briefing · {fmtDate(briefing.day)}
            </h2>
            {behindToday ? (
              <span className="rounded bg-warn/10 px-1.5 py-0.5 text-[10px] font-medium text-warn">
                waiting on today&apos;s WHOOP
              </span>
            ) : null}
          </div>
          <p className="text-base font-medium leading-snug text-text sm:text-lg">
            {briefing.headline ??
              (behindToday
                ? "Yesterday’s scores are in — sync again after WHOOP posts today’s recovery."
                : "Your day is coming into focus.")}
          </p>
          {briefing.readiness_sentence ? (
            <p className="mt-1 text-sm text-text-dim">
              {briefing.readiness_sentence}
            </p>
          ) : null}
        </div>
      </header>

      {coachNote?.note ? (
        <div className="flex min-w-0 items-start gap-2.5 rounded-lg border border-accent/25 bg-accent/[0.06] p-3 sm:p-3.5">
          <Sparkles size={14} className="mt-0.5 shrink-0 text-accent" />
          <div className="min-w-0">
            <div className="mb-0.5 flex items-center gap-2">
              <span className="text-[10px] uppercase tracking-widest text-accent">
                Coach&apos;s note
              </span>
              {coachNote.evidence_tier ? (
                <span className="rounded bg-panel-2 px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wide text-text-dim">
                  {coachNote.evidence_tier}
                </span>
              ) : null}
            </div>
            <p className="text-sm text-text-dim">{coachNote.note}</p>
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-5">
        <StatVsBaseline
          label="Recovery"
          value={briefing.recovery}
          baseline={briefing.recovery_baseline}
          unit="%"
        />
        <StatVsBaseline
          label="HRV"
          value={briefing.hrv_ms}
          baseline={briefing.hrv_baseline}
          unit="ms"
        />
        <StatVsBaseline
          label="Resting HR"
          value={briefing.rhr}
          baseline={briefing.rhr_baseline}
          unit="bpm"
          higherIsBetter={false}
        />
        <StatVsBaseline
          label="Sleep"
          value={briefing.sleep_hours}
          baseline={briefing.sleep_baseline}
          unit="h"
          digits={1}
        />
        <div className="col-span-2 sm:col-span-1">
          <LoadRatioStat acwr={briefing.acwr} />
        </div>
      </div>

      <div className="grid min-w-0 gap-4 lg:grid-cols-2 lg:gap-5">
        <div className="min-w-0 rounded-lg border border-border bg-panel-2 p-3 sm:p-4">
          <h3 className="mb-3 text-xs uppercase tracking-widest text-text-faint">
            Load vs. recovery
          </h3>
          <LoadRecoveryChart points={series} />
        </div>
        <div className="min-w-0 rounded-lg border border-border bg-panel-2 p-3 sm:p-4">
          <BodyVolumeChart points={series} />
        </div>
      </div>

      {flags.length > 0 || insights.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {flags.length > 0 ? (
            <div className="rounded-lg border border-border bg-panel-2 p-3 sm:p-4">
              <h3 className="mb-2 text-xs uppercase tracking-widest text-text-faint">
                Flags & streaks
              </h3>
              <ul className="space-y-1.5">
                {flags.map((f, i) => (
                  <FlagRow key={`${f.type}-${i}`} flag={f} />
                ))}
              </ul>
            </div>
          ) : null}
          {insights.length > 0 ? (
            <div className="rounded-lg border border-border bg-panel-2 p-3 sm:p-4">
              <h3 className="mb-2 text-xs uppercase tracking-widest text-text-faint">
                Patterns
              </h3>
              <ul className="space-y-1.5">
                {insights.map((ins, i) => (
                  <li
                    key={`${ins.type}-${i}`}
                    className="flex min-w-0 flex-col text-sm text-text-dim"
                  >
                    <span className="text-text">{ins.message}</span>
                    {ins.detail ? (
                      <span className="text-[11px] text-text-faint">
                        {ins.detail}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
