"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, AlertTriangle, XCircle, Plug } from "lucide-react";
import { SOURCE_META, SOURCES, type Source } from "@/lib/normalized/types";
import type { ConnectionView } from "@/lib/queries/dashboard";
import { relativeTime } from "@/lib/format";

type Health = "ok" | "warn" | "bad" | "off";

function health(conn: ConnectionView | undefined): Health {
  if (!conn || conn.status === "disconnected") return "off";
  if (conn.status === "error") return "bad";
  if (conn.status === "expired") return "bad";
  const stale =
    conn.lastSyncAt != null &&
    Date.now() - new Date(conn.lastSyncAt).getTime() > 24 * 3600 * 1000;
  return stale ? "warn" : "ok";
}

function StatusIcon({ h }: { h: Health }) {
  if (h === "ok") return <CheckCircle2 size={16} className="text-good" />;
  if (h === "warn") return <AlertTriangle size={16} className="text-warn" />;
  if (h === "bad") return <XCircle size={16} className="text-bad" />;
  return <Plug size={16} className="text-text-faint" />;
}

function statusText(conn: ConnectionView | undefined, h: Health): string {
  if (h === "off") return "Not connected";
  if (h === "bad")
    return conn?.status === "expired"
      ? "Token expired — reconnect"
      : "Last sync failed — retry";
  if (h === "warn")
    return `Stale · last sync ${relativeTime(conn?.lastSyncAt ?? null)}`;
  return `Connected · synced ${relativeTime(conn?.lastSyncAt ?? null)}`;
}

export function ConnectionPanel({
  connections,
  configured,
}: {
  connections: ConnectionView[];
  configured: Source[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<Source | null>(null);
  const bySource = new Map(connections.map((c) => [c.source, c]));

  async function disconnect(source: Source) {
    setBusy(source);
    try {
      await fetch(`/api/connections/${source}/disconnect`, { method: "POST" });
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="min-w-0 rounded-xl border border-border bg-panel p-4 sm:p-5">
      <h2 className="mb-4 text-xs uppercase tracking-widest text-text-faint">
        Connections
      </h2>
      <div className="flex flex-col divide-y divide-border">
        {SOURCES.map((source) => {
          const conn = bySource.get(source);
          const h = health(conn);
          const meta = SOURCE_META[source];
          const isConfigured = configured.includes(source);
          const connected = h !== "off";
          return (
            <div
              key={source}
              className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md font-mono text-xs font-bold"
                  style={{
                    color: meta.accent,
                    background: `${meta.accent}18`,
                    border: `1px solid ${meta.accent}44`,
                  }}
                >
                  {meta.short}
                </span>
                <div className="flex min-w-0 flex-col">
                  <span className="text-sm font-medium text-text">
                    {meta.label}
                  </span>
                  <span className="flex min-w-0 items-center gap-1.5 text-xs text-text-dim">
                    <StatusIcon h={h} />
                    <span className="min-w-0 break-words">
                      {isConfigured
                        ? statusText(conn, h)
                        : "Provider not configured"}
                    </span>
                  </span>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2 pl-11 sm:pl-0">
                {connected ? (
                  <button
                    onClick={() => disconnect(source)}
                    disabled={busy === source}
                    className="cursor-pointer rounded border border-border px-2.5 py-1 text-xs text-text-dim transition-colors hover:border-bad hover:text-bad disabled:opacity-50"
                  >
                    Disconnect
                  </button>
                ) : null}
                {isConfigured ? (
                  <a
                    href={`/api/connections/${source}/start`}
                    className="cursor-pointer rounded px-2.5 py-1 text-xs font-medium transition-colors"
                    style={{
                      color: meta.accent,
                      border: `1px solid ${meta.accent}66`,
                    }}
                  >
                    {connected ? "Reconnect" : "Connect"}
                  </a>
                ) : (
                  <span className="rounded border border-border px-2.5 py-1 text-xs text-text-faint">
                    Setup needed
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
