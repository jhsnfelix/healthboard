"use client";
import { useEffect, useState } from "react";

export type SyncStatus = "idle" | "syncing" | "stale";

/**
 * Briefing screen header: mono date, a large Satoshi time-of-day greeting, and
 * a sync-status dot. Time and date are computed client-side so they reflect the
 * user's local clock. Sync status is driven by the shell (dumb prop).
 */
export function BriefingHeader({
  name,
  syncStatus = "idle",
}: {
  name: string;
  syncStatus?: SyncStatus;
}) {
  // Compute once on mount so the date/greeting reflect the user's local clock
  // without risking a server/client hydration mismatch.
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional client-only clock init after hydration
    setNow(new Date());
  }, []);

  const dateLabel = now
    ? now
        .toLocaleDateString("en-US", {
          weekday: "short",
          day: "2-digit",
          month: "short",
        })
        .replace(",", "")
    : "";
  const greeting = now ? timeGreeting(now.getHours()) : "Hello";

  const dotLabel =
    syncStatus === "syncing"
      ? "SYNCING"
      : syncStatus === "stale"
        ? "STALE"
        : "SYNCED";
  const dotClass =
    syncStatus === "syncing"
      ? "bg-accent shadow-[0_0_9px_var(--accent)] motion-safe:animate-[pulse_1.6s_ease-in-out_infinite]"
      : syncStatus === "stale"
        ? "bg-alert shadow-[0_0_8px_var(--alert)]"
        : "bg-cool shadow-[0_0_8px_var(--cool)]";

  return (
    <header className="flex items-start justify-between gap-3 px-0.5 pb-5 pt-2.5">
      <div className="min-w-0">
        <div className="font-mono text-[11px] font-medium uppercase tracking-[0.13em] text-dim">
          {dateLabel || "\u00a0"}
        </div>
        <h1 className="mt-2 font-sans text-[27px] font-black leading-[1.1] tracking-[-0.028em] text-text">
          {greeting}, {name}
        </h1>
      </div>
      <div className="flex shrink-0 items-center gap-[7px] pt-[7px] font-mono text-[10.5px] font-medium uppercase tracking-[0.04em] text-dim">
        <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} aria-hidden />
        {dotLabel}
      </div>
    </header>
  );
}

function timeGreeting(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}
