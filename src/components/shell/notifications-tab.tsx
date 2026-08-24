"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { PendingPromptView } from "@/lib/coach/prompting";
import { Button } from "@/components/ui";

const RPE_TARGETS = [1, 3, 5, 7, 9];
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

function sportLabel(item: PendingPromptView): string {
  const raw = item.sportType ?? item.sportFamily;
  return raw ? raw.replace(/_/g, " ") : "session";
}

function sportEmoji(item: PendingPromptView): string {
  const key = `${item.sportFamily ?? ""} ${item.sportType ?? ""}`.toLowerCase();
  if (/ride|cycl|bike/.test(key)) return "🚴";
  if (/run|jog/.test(key)) return "🏃";
  if (/swim/.test(key)) return "🏊";
  if (/strength|weight|lift|gym/.test(key)) return "🏋️";
  if (/walk|hike/.test(key)) return "🚶";
  if (/row/.test(key)) return "🚣";
  return "⚡";
}

function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const startOfToday = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  ).getTime();
  const diffDays = Math.floor((startOfToday - d.getTime()) / 86_400_000);
  if (d.getTime() >= startOfToday) return "Today";
  if (diffDays < 1) return "Yesterday";
  return d.toLocaleDateString(undefined, {
    weekday: "long",
    month: "short",
    day: "numeric",
  });
}

function timeLabel(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

/** One inbox row: activity summary plus inline effort + notes logging. */
function PromptRow({ item }: { item: PendingPromptView }) {
  const router = useRouter();
  const [rpe, setRpe] = useState<number | null>(null);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const anchor = item.startTime ?? item.createdAt;

  async function save() {
    if (busy) return;
    setBusy(true);
    const trimmed = notes.trim();
    const body = trimmed
      ? {
          activity_group_id: item.activityGroupId,
          source: "text" as const,
          raw_text: trimmed,
          rpe,
        }
      : { activity_group_id: item.activityGroupId, source: "taps" as const, rpe };
    await fetch("/api/coach/log", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => {});
    router.refresh();
  }

  async function skip() {
    if (busy) return;
    setBusy(true);
    await fetch(`/api/coach/prompts/${item.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "skipped" }),
    }).catch(() => {});
    router.refresh();
  }

  return (
    <div className="rounded-[13px] border border-line bg-surface p-3.5">
      <div className="flex items-center gap-3">
        <span className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-xl bg-strava/10 text-[17px]">
          {sportEmoji(item)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate font-sans text-[14.5px] font-bold capitalize leading-tight tracking-[-0.015em] text-text">
            {sportLabel(item)}
          </div>
          <div className="mt-1 font-mono text-[10.5px] tracking-[0.04em] text-dim">
            {timeLabel(anchor)}
          </div>
        </div>
      </div>

      <div className="mb-1.5 mt-3.5 font-mono text-[10px] uppercase tracking-[0.15em] text-dim">
        Effort · optional
      </div>
      <div className="mb-3 flex gap-1.5">
        {RPE_TARGETS.map((n) => (
          <button
            key={n}
            onClick={() => setRpe((cur) => (cur === n ? null : n))}
            aria-pressed={rpe === n}
            className={`tnum grid h-10 flex-1 place-items-center rounded-[9px] border font-mono text-[13px] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
              rpe === n
                ? "border-accent bg-accent font-semibold text-white"
                : "border-line bg-surface text-muted hover:border-accent/60"
            }`}
          >
            {n}
          </button>
        ))}
      </div>

      <textarea
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="How did it feel? Coach reads it and fills in the rest."
        className="min-h-[64px] w-full resize-none rounded-[11px] border border-line bg-surface p-3 font-sans text-[13px] leading-[1.55] text-text outline-none placeholder:text-dim focus:border-accent"
      />

      <div className="mt-3 flex gap-2">
        <Button onClick={skip} disabled={busy}>
          Skip
        </Button>
        <Button variant="primary" onClick={save} disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </Button>
      </div>
    </div>
  );
}

/**
 * Notifications inbox: every unrated activity that's waiting on feedback,
 * grouped by day. Replaces the popup chain — nothing here interrupts you, and a
 * bulk action clears anything older than a week in one tap.
 */
export function NotificationsTab({ items }: { items: PendingPromptView[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  // Freeze "now" at mount so the render stays pure across re-renders.
  const [now] = useState(() => Date.now());

  const groups = useMemo(() => {
    const map = new Map<string, PendingPromptView[]>();
    for (const item of items) {
      const key = dayLabel(item.startTime ?? item.createdAt);
      const list = map.get(key) ?? [];
      list.push(item);
      map.set(key, list);
    }
    return [...map.entries()];
  }, [items]);

  const stale = useMemo(
    () => items.filter((i) => now - new Date(i.createdAt).getTime() > WEEK_MS),
    [items, now],
  );

  async function skipStale() {
    if (busy || stale.length === 0) return;
    setBusy(true);
    await Promise.all(
      stale.map((i) =>
        fetch(`/api/coach/prompts/${i.id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "skipped" }),
        }).catch(() => {}),
      ),
    );
    router.refresh();
  }

  return (
    <div className="space-y-4 pt-2">
      <div className="flex items-center justify-between gap-3">
        <h1 className="px-0.5 font-sans text-[22px] font-black tracking-[-0.02em] text-text">
          Inbox
        </h1>
        {stale.length > 0 ? (
          <button
            onClick={skipStale}
            disabled={busy}
            className="rounded-md border border-line px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-dim transition-colors hover:text-text disabled:opacity-40"
          >
            Skip {stale.length} older than a week
          </button>
        ) : null}
      </div>

      {items.length === 0 ? (
        <div className="rounded-[13px] border border-line bg-surface px-4 py-10 text-center text-sm text-dim">
          You&apos;re all caught up. New activities show up here to rate whenever
          you like — no popups.
        </div>
      ) : (
        groups.map(([label, rows]) => (
          <div key={label} className="space-y-2.5">
            <div className="px-0.5 font-mono text-[10px] uppercase tracking-[0.15em] text-dim">
              {label}
            </div>
            {rows.map((item) => (
              <PromptRow key={item.id} item={item} />
            ))}
          </div>
        ))
      )}
    </div>
  );
}
