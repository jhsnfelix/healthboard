import type {
  DerivedDailyRow,
  DerivedFlag,
  DerivedInsight,
  EvidenceTier,
} from "@/lib/db/types";
import type { DerivedSeriesPoint } from "@/lib/queries/dashboard";
import { LoadRecoveryChart } from "@/components/load-recovery-chart";
import { CoachNoteCard } from "@/components/coach-note-card";
import {
  type Direction,
  FlagRow,
  MetricTile,
  SectionHeader,
  SourceChip,
} from "@/components/ui";
import type { Source } from "@/lib/normalized/types";

/** Signed delta of a value against its rolling baseline, formatted for a tile. */
function baselineDelta(
  value: number | null,
  baseline: number | null,
  opts: {
    higherIsBetter?: boolean;
    digits?: number;
    minAbs?: number;
    vs?: string;
    format?: (v: number) => string;
  } = {},
): { delta: string; direction: Direction } {
  const {
    higherIsBetter = true,
    digits = 0,
    minAbs = 0.5,
    vs = "vs 30d",
    format,
  } = opts;
  if (value == null) return { delta: "", direction: "flat" };
  if (baseline == null) return { delta: "baseline building", direction: "flat" };
  const diff = value - baseline;
  const abs = Math.abs(diff);
  if (abs < minAbs) return { delta: "= baseline", direction: "flat" };
  const arrow = diff > 0 ? "↑" : "↓";
  const shown = format ? format(abs) : abs.toFixed(digits);
  const favourable = diff > 0 === higherIsBetter;
  return {
    delta: `${arrow} ${shown} ${vs}`,
    direction: favourable ? "up" : "down",
  };
}

/** Hours (decimal) rendered as H:MM. */
function hoursToHM(h: number | null): string {
  if (h == null || Number.isNaN(h)) return "—";
  const total = Math.round(h * 60);
  const hh = Math.floor(total / 60);
  const mm = total % 60;
  return `${hh}:${String(mm).padStart(2, "0")}`;
}

/** ACWR has an ideal band (~1.0), not a baseline — describe the band + tone. */
function acwrTile(acwr: number | null): { value: string; delta: string; direction: Direction } {
  if (acwr == null) return { value: "—", delta: "building", direction: "flat" };
  const value = acwr.toFixed(2);
  if (acwr > 1.5) return { value, delta: "spiking", direction: "down" };
  if (acwr > 1.3) return { value, delta: "climbing", direction: "down" };
  if (acwr >= 0.8) return { value, delta: "in range", direction: "flat" };
  return { value, delta: "easing", direction: "flat" };
}

/** Latest EWMA weight plus the change across the series window, for the tile. */
function weightTile(series: DerivedSeriesPoint[]): {
  value: string;
  delta: string;
  direction: Direction;
} {
  const weights = series.filter((p) => p.weightEwma != null);
  const last = weights[weights.length - 1];
  const firstPt = weights[0];
  if (!last || !firstPt) return { value: "—", delta: "", direction: "flat" };
  const latest = last.weightEwma as number;
  const first = firstPt.weightEwma as number;
  const diff = latest - first;
  const value = latest.toFixed(1);
  if (Math.abs(diff) < 0.15) return { value, delta: "steady / 30d", direction: "flat" };
  // Weight has no universally "good" direction — keep it neutral (muted).
  return {
    delta: `${diff > 0 ? "↑" : "↓"} ${Math.abs(diff).toFixed(1)} / 30d`,
    direction: "flat",
    value,
  };
}

/** Split the headline so the first strong clause can be tinted violet. */
function HeadlineText({ text }: { text: string }) {
  const match = text.match(/^([^.—]+[.—])(.*)$/);
  const lead = match?.[1];
  if (!lead) return <>{text}</>;
  const rest = match?.[2]?.trim();
  return (
    <>
      <em className="not-italic text-accent">{lead.trim()}</em>
      {rest ? ` ${rest}` : ""}
    </>
  );
}

function flagTone(f: DerivedFlag): "positive" | "watch" {
  // Two-tone system: informational/streak reads positive (cyan), anything that
  // wants attention reads watch (violet).
  return f.severity === "info" ? "positive" : "watch";
}

/**
 * The morning report, headline-led. A synthesized headline dominates; every
 * metric below is shown against the user's own rolling baseline; the
 * load-vs-recovery overlay, detected flags, and the coach's note follow. All of
 * it is precomputed at sync time — this component only presents it.
 */
export function DailyBriefing({
  briefing,
  series,
  calendarToday,
  coachNote,
  connectedSources,
}: {
  briefing: DerivedDailyRow | null;
  series: DerivedSeriesPoint[];
  /** UTC calendar date `YYYY-MM-DD` for "is this briefing for today?" */
  calendarToday?: string;
  coachNote?: { note: string | null; evidence_tier: EvidenceTier | null } | null;
  /** Sources with a live connection, for the headline attribution chips. */
  connectedSources?: Source[];
}) {
  if (!briefing) {
    return (
      <section className="fade-in rounded-card border border-line bg-surface p-5">
        <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.18em] text-dim">
          Today&apos;s read
        </div>
        <p className="font-sans text-sm text-muted">
          Connect a source and sync — your briefing synthesizes recovery,
          training load, and body trends into one daily read.
        </p>
      </section>
    );
  }

  const flags: DerivedFlag[] = briefing.flags ?? [];
  const insights: DerivedInsight[] = briefing.insights ?? [];
  const behindToday = calendarToday != null && briefing.day < calendarToday;
  const chips = (connectedSources && connectedSources.length > 0
    ? connectedSources
    : (["whoop", "strava", "withings"] as Source[]));

  const recovery = baselineDelta(briefing.recovery, briefing.recovery_baseline, {
    vs: "vs 30d",
  });
  const hrv = baselineDelta(briefing.hrv_ms, briefing.hrv_baseline, {
    vs: "vs base",
    minAbs: 1,
  });
  const rhr = baselineDelta(briefing.rhr, briefing.rhr_baseline, {
    higherIsBetter: false,
    vs: "vs base",
    minAbs: 1,
  });
  const sleep = baselineDelta(briefing.sleep_hours, briefing.sleep_baseline, {
    minAbs: 0.08,
    format: (v) => `${Math.floor(v)}:${String(Math.round((v % 1) * 60)).padStart(2, "0")}`,
  });
  const acwr = acwrTile(briefing.acwr);
  const weight = weightTile(series);

  const headline =
    briefing.headline ??
    (behindToday
      ? "Yesterday's scores are in — sync again after WHOOP posts today's recovery."
      : "Your day is coming into focus.");

  return (
    <section className="fade-in min-w-0 max-w-full space-y-0">
      {/* Headline — the signature card */}
      <div className="relative mb-4 overflow-hidden rounded-card border border-line bg-surface-2 px-[19px] py-[21px]">
        <span
          className="absolute inset-y-0 left-0 w-[3px] bg-accent"
          aria-hidden
        />
        <div className="mb-3 font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-dim">
          Today&apos;s read
        </div>
        <h2 className="font-sans text-[20px] font-bold leading-[1.4] tracking-[-0.02em] text-text">
          <HeadlineText text={headline} />
        </h2>
        {briefing.readiness_sentence &&
        briefing.readiness_sentence !== headline ? (
          <p className="mt-2 font-sans text-sm leading-relaxed text-muted">
            {briefing.readiness_sentence}
          </p>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-1.5 border-t border-line pt-[15px]">
          {chips.map((s) => (
            <SourceChip key={s} source={s} />
          ))}
        </div>
      </div>

      {/* Metrics — every number against the user's own baseline */}
      <div className="mb-3.5 grid grid-cols-3 gap-2.5">
        <MetricTile label="Recovery" value={fmtOrDash(briefing.recovery)} unit="%" delta={recovery.delta} direction={recovery.direction} />
        <MetricTile label="HRV" value={fmtOrDash(briefing.hrv_ms)} unit="ms" delta={hrv.delta} direction={hrv.direction} />
        <MetricTile label="RHR" value={fmtOrDash(briefing.rhr)} unit="bpm" delta={rhr.delta} direction={rhr.direction} />
      </div>
      <div className="mb-3.5 grid grid-cols-3 gap-2.5">
        <MetricTile label="Sleep" value={hoursToHM(briefing.sleep_hours)} delta={sleep.delta} direction={sleep.direction} />
        <MetricTile label="ACWR" value={acwr.value} delta={acwr.delta} direction={acwr.direction} />
        <MetricTile label="Weight" value={weight.value} unit={weight.value === "—" ? undefined : "kg"} delta={weight.delta} direction={weight.direction} />
      </div>

      {/* Load vs recovery */}
      <SectionHeader title="Load vs Recovery" action="14d ›" />
      <div className="rounded-card border border-line bg-surface p-3.5">
        <LoadRecoveryChart points={series} />
      </div>

      {/* Flags & streaks */}
      {flags.length > 0 || insights.length > 0 ? (
        <>
          <SectionHeader title="Flags" />
          {flags.map((f, i) => (
            <FlagRow
              key={`${f.type}-${i}`}
              tone={flagTone(f)}
              glyph={f.severity === "info" ? "↑" : "!"}
              text={f.message}
            />
          ))}
          {insights.map((ins, i) => (
            <FlagRow
              key={`${ins.type}-${i}`}
              tone="watch"
              glyph="~"
              text={ins.message}
              caption={ins.detail ?? undefined}
            />
          ))}
        </>
      ) : null}

      {/* Coach's note */}
      {coachNote?.note ? (
        <>
          <SectionHeader title="Coach's note" />
          <CoachNoteCard note={coachNote.note} tier={coachNote.evidence_tier} />
        </>
      ) : null}
    </section>
  );
}

function fmtOrDash(v: number | null): string {
  if (v == null || Number.isNaN(v)) return "—";
  return Math.round(v).toLocaleString();
}
