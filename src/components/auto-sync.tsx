"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";

/**
 * Stale-triggered background sync on page load. The dashboard renders instantly
 * from the store; this then asks the server to refresh only the providers past
 * their freshness horizon (the server skips fresh ones and reuses the existing
 * rate-limit/backoff guards). When new data lands, it refreshes the view.
 */
export function AutoSync({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const [syncing, setSyncing] = useState(false);
  const ran = useRef(false);

  useEffect(() => {
    if (!enabled || ran.current) return;
    ran.current = true;
    let cancelled = false;
    setSyncing(true);

    fetch("/api/sync?mode=auto", { method: "POST" })
      .then((r) => (r.ok ? r.json() : null))
      .then((res) => {
        if (cancelled) return;
        // Only re-render when the server actually pulled something new.
        if (res && !res.skipped) router.refresh();
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setSyncing(false);
      });

    return () => {
      cancelled = true;
    };
  }, [enabled, router]);

  if (!syncing) return null;

  return (
    <div className="fixed bottom-4 right-4 z-30 flex max-w-[calc(100vw-2rem)] items-center gap-2 rounded-full border border-border bg-panel/90 px-3 py-1.5 text-xs text-text-dim shadow-lg backdrop-blur fade-in pb-[max(0.375rem,env(safe-area-inset-bottom))]">
      <RefreshCw size={13} className="animate-spin text-accent" />
      Syncing latest…
    </div>
  );
}
