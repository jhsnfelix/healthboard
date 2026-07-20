import { SOURCE_META, type Source } from "@/lib/normalized/types";

/** Small source chip used to attribute every metric to its origin. */
export function SourceBadge({
  source,
  size = "sm",
}: {
  source: Source;
  size?: "sm" | "xs";
}) {
  const meta = SOURCE_META[source];
  const pad = size === "xs" ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-xs";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded font-mono font-medium uppercase tracking-wide ${pad}`}
      style={{
        color: meta.accent,
        border: `1px solid ${meta.accent}55`,
        background: `${meta.accent}14`,
      }}
    >
      <span
        className="inline-block h-1.5 w-1.5 rounded-full"
        style={{ background: meta.accent }}
        aria-hidden
      />
      {meta.label}
    </span>
  );
}
