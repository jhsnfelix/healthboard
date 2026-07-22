import { SOURCE_META, type ReadinessBand, type Source } from "@/lib/normalized/types";

/** Client-safe display formatters. Return an em dash for missing values. */
const DASH = "—";

export function fmtInt(v: number | null | undefined): string {
  if (v == null || Number.isNaN(v)) return DASH;
  return Math.round(v).toLocaleString();
}

export function fmtNum(
  v: number | null | undefined,
  digits = 1,
): string {
  if (v == null || Number.isNaN(v)) return DASH;
  return v.toFixed(digits);
}

export function fmtDurationHM(sec: number | null | undefined): string {
  if (sec == null || Number.isNaN(sec)) return DASH;
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

export function fmtDistanceKm(m: number | null | undefined): string {
  if (m == null || Number.isNaN(m)) return DASH;
  return `${(m / 1000).toFixed(2)} km`;
}

export function fmtDate(iso: string): string {
  // Pin the locale so server and client render identically (a `undefined`
  // locale resolves to the host default, which differs between the Node server
  // and the browser and triggers a hydration mismatch).
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function fmtTime(iso: string, offsetMinutes: number | null): string {
  const local = new Date(new Date(iso).getTime() + (offsetMinutes ?? 0) * 60_000);
  return local.toISOString().slice(11, 16);
}

export function relativeTime(iso: string | null): string {
  if (!iso) return "never";
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diffMs / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

export function sourceAccent(source: Source): string {
  return SOURCE_META[source].accent;
}

const STALE_MS = 24 * 60 * 60 * 1000;

/** True when a source's last successful sync is older than 24h. */
export function isStale(lastSyncAt: string | null | undefined): boolean {
  if (!lastSyncAt) return false;
  return Date.now() - new Date(lastSyncAt).getTime() > STALE_MS;
}

/** Epoch ms for `days` ago (helper keeps time-impurity out of render bodies). */
export function daysAgoMs(days: number): number {
  return Date.now() - days * 86_400_000;
}

export const BAND_COLOR: Record<ReadinessBand, string> = {
  green: "var(--good)",
  amber: "var(--warn)",
  red: "var(--bad)",
  unknown: "var(--text-faint)",
};

export const BAND_LABEL: Record<ReadinessBand, string> = {
  green: "Good",
  amber: "Moderate",
  red: "Low",
  unknown: "No data",
};
