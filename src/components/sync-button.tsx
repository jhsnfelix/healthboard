"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import type { SyncReport } from "@/lib/sync/engine";

/** Triggers an on-demand sync and surfaces a compact result line. */
export function SyncButton({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "syncing">("idle");
  const [msg, setMsg] = useState<string | null>(null);
  const [tone, setTone] = useState<"ok" | "warn" | "bad">("ok");

  async function run() {
    setState("syncing");
    setMsg(null);
    try {
      const res = await fetch("/api/sync", { method: "POST" });
      const report = (await res.json()) as SyncReport | { error: string };
      if (!res.ok || "error" in report) {
        setTone("bad");
        setMsg("error" in report ? report.error : "Sync failed");
      } else {
        const totals = report.sources.reduce(
          (acc, s) => ({
            n: acc.n + s.daily.inserted + s.activities.inserted,
            m: acc.m + s.daily.updated + s.activities.updated,
          }),
          { n: 0, m: 0 },
        );
        setTone(
          report.overall === "ok"
            ? "ok"
            : report.overall === "partial"
              ? "warn"
              : "bad",
        );
        setMsg(
          report.sources.length === 0
            ? "No sources connected"
            : report.overall === "partial"
              ? `Partial · ${totals.n}/${totals.m}`
              : report.overall === "error"
                ? "All sources failed"
                : `${totals.n} new / ${totals.m} upd`,
        );
        router.refresh();
      }
    } catch (e) {
      setTone("bad");
      setMsg(e instanceof Error ? e.message : "Sync failed");
    } finally {
      setState("idle");
    }
  }

  const toneColor =
    tone === "ok" ? "text-good" : tone === "warn" ? "text-warn" : "text-bad";

  return (
    <div className="flex items-center gap-2">
      <button
        onClick={run}
        disabled={state === "syncing"}
        className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md border border-border-strong bg-panel-2 text-text transition-colors hover:border-accent hover:text-accent disabled:cursor-wait disabled:opacity-60 sm:h-auto sm:w-auto sm:gap-2 sm:px-3 sm:py-1.5"
        aria-label={state === "syncing" ? "Syncing" : "Sync now"}
        title={state === "syncing" ? "Syncing…" : "Sync now"}
      >
        <RefreshCw
          size={15}
          className={state === "syncing" ? "animate-spin" : ""}
        />
        <span className="hidden sm:inline">
          {state === "syncing" ? "Syncing…" : compact ? "Sync" : "Sync now"}
        </span>
      </button>
      {msg ? (
        <span
          className={`hidden max-w-[10rem] truncate text-xs md:inline ${toneColor}`}
          title={msg}
        >
          {msg}
        </span>
      ) : null}
    </div>
  );
}
