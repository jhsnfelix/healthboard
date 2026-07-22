import { SOURCE_META, type Source } from "@/lib/normalized/types";

/** Source token CSS-var per source — attribution accents only, never fills. */
export const SOURCE_VAR: Record<Source, string> = {
  whoop: "var(--whoop)",
  oura: "var(--oura)",
  strava: "var(--strava)",
  withings: "var(--withings)",
};

/**
 * Source attribution chip: a 5px source dot + mono label on a faint fill.
 * Replaces the old bordered `SourceBadge` styling for the redesign.
 */
export function SourceChip({ source }: { source: Source }) {
  return (
    <span className="inline-flex items-center rounded-[5px] bg-white/[0.04] px-2 py-[5px] font-mono text-[9px] font-medium uppercase tracking-[0.1em] text-muted">
      <span
        className="mr-[5px] inline-block h-[5px] w-[5px] rounded-full align-middle"
        style={{ background: SOURCE_VAR[source] }}
        aria-hidden
      />
      {SOURCE_META[source].label}
    </span>
  );
}
