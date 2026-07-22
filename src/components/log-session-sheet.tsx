"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { PromptContext } from "@/lib/queries/dashboard";
import { SOURCE_META } from "@/lib/normalized/types";
import { BottomSheet, Button } from "@/components/ui";
import { fmtDistanceKm, fmtInt, fmtTime } from "@/lib/format";

const RPE_TARGETS = [1, 3, 5, 7, 9];

/** Rough emoji per sport family for the activity card icon. */
function sportEmoji(family: string | null, sport: string | null): string {
  const key = `${family ?? ""} ${sport ?? ""}`.toLowerCase();
  if (/ride|cycl|bike/.test(key)) return "🚴";
  if (/run|jog/.test(key)) return "🏃";
  if (/swim/.test(key)) return "🏊";
  if (/strength|weight|lift|gym/.test(key)) return "🏋️";
  if (/walk|hike/.test(key)) return "🚶";
  if (/row/.test(key)) return "🚣";
  return "⚡";
}

function timeOfDayLabel(iso: string, offset: number | null): string {
  const local = new Date(new Date(iso).getTime() + (offset ?? 0) * 60_000);
  const h = local.getUTCHours();
  if (h < 12) return "Morning";
  if (h < 17) return "Afternoon";
  return "Evening";
}

function relativeMinutes(iso: string): string {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  return `${h} h ago`;
}

/**
 * Bottom-sheet session logger. Presents the just-detected activity (merged
 * across sources where applicable), a 5-target effort selector, and a free-text
 * notes field the coach reads. Saving posts to the existing /api/coach/log.
 */
export function LogSessionSheet({
  open,
  onClose,
  context,
}: {
  open: boolean;
  onClose: () => void;
  context: PromptContext | null;
}) {
  const router = useRouter();
  const [rpe, setRpe] = useState<number | null>(null);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const durationMin =
    context?.durationSec != null ? Math.round(context.durationSec / 60) : null;
  const sportLabel = context?.sportType
    ? context.sportType.replace(/_/g, " ")
    : "session";
  const title = context
    ? `${timeOfDayLabel(context.startTime, context.tzOffsetMinutes)} ${sportLabel}`
    : "Session";

  const stats = context
    ? [
        context.distanceM != null ? fmtDistanceKm(context.distanceM).toUpperCase() : null,
        context.avgHr != null ? `AVG ${fmtInt(context.avgHr)} BPM` : null,
        fmtTime(context.startTime, context.tzOffsetMinutes),
      ].filter(Boolean)
    : [];

  async function save() {
    if (saving) return;
    setSaving(true);
    const trimmed = notes.trim();
    const groupId = context?.activityGroupId ?? null;
    const body = trimmed
      ? {
          activity_group_id: groupId,
          source: "text" as const,
          raw_text: trimmed,
          rpe,
        }
      : { activity_group_id: groupId, source: "taps" as const, rpe };
    await fetch("/api/coach/log", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => {});
    setSaving(false);
    onClose();
    router.refresh();
  }

  async function skip() {
    if (context?.promptId) {
      await fetch(`/api/coach/prompts/${context.promptId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "skipped" }),
      }).catch(() => {});
    }
    onClose();
    router.refresh();
  }

  return (
    <BottomSheet open={open} onClose={onClose}>
      <div className="px-0.5 pb-4">
        <div className="font-sans text-[20px] font-black leading-tight tracking-[-0.03em] text-text">
          How did that go?
        </div>
        {context ? (
          <div className="mt-2 font-mono text-[10.5px] tracking-[0.05em] text-dim">
            Detected {relativeMinutes(context.createdAt)}
          </div>
        ) : null}
      </div>

      {context ? (
        <div className="mb-4 flex items-center gap-3 rounded-[13px] border border-line bg-surface p-3.5">
          <span className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-xl bg-strava/10 text-[17px]">
            {sportEmoji(context.sportFamily, context.sportType)}
          </span>
          <div className="min-w-0">
            <div className="font-sans text-[14.5px] font-bold capitalize leading-tight tracking-[-0.015em] text-text">
              {title}
              {durationMin != null ? (
                <span className="lowercase"> · {durationMin} min</span>
              ) : null}
            </div>
            {stats.length > 0 ? (
              <div className="tnum mt-1.5 font-mono text-[10.5px] tracking-[0.04em] text-dim">
                {stats.join(" · ")}
              </div>
            ) : null}
            {context.merged ? (
              <span className="mt-2 inline-flex items-center gap-1.5 rounded-[5px] bg-cool/[0.12] px-1.5 py-1 font-mono text-[9px] uppercase tracking-[0.09em] text-cool">
                ◇ Merged — {context.sources.map((s) => SOURCE_META[s].label).join(" + ")}
              </span>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="mb-1.5 mt-0.5 font-mono text-[10px] uppercase tracking-[0.15em] text-dim">
        Effort · optional
      </div>
      <div className="mb-5 flex gap-1.5">
        {RPE_TARGETS.map((n) => (
          <button
            key={n}
            onClick={() => setRpe((cur) => (cur === n ? null : n))}
            aria-pressed={rpe === n}
            className={`tnum grid h-11 flex-1 place-items-center rounded-[9px] border font-mono text-[13px] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
              rpe === n
                ? "border-accent bg-accent font-semibold text-white"
                : "border-line bg-surface text-muted hover:border-accent/60"
            }`}
          >
            {n}
          </button>
        ))}
      </div>

      <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.15em] text-dim">
        Notes
      </div>
      <textarea
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Just write normally — Coach reads it and fills in the rest."
        className="min-h-[98px] w-full resize-none rounded-[13px] border border-line bg-surface p-3.5 font-sans text-[13.5px] leading-[1.58] text-text outline-none placeholder:text-dim focus:border-accent"
      />
      <div className="mb-4 mt-3 px-0.5 font-mono text-[10.5px] leading-[1.55] text-dim">
        Just write normally — Coach reads it and fills in the rest.
      </div>

      <div className="flex gap-2">
        <Button onClick={skip} disabled={saving}>
          Skip
        </Button>
        <Button variant="primary" onClick={save} disabled={saving}>
          {saving ? "Saving…" : "Save session"}
        </Button>
      </div>
    </BottomSheet>
  );
}
