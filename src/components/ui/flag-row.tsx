export type FlagTone = "positive" | "watch";

/**
 * A detected flag/streak line: surface card with a coloured left edge (cyan for
 * positive/streak, violet for watch), a mono glyph, Satoshi prose, and a mono
 * source/window caption below.
 */
export function FlagRow({
  tone,
  glyph,
  text,
  caption,
}: {
  tone: FlagTone;
  glyph?: string;
  text: string;
  caption?: string;
}) {
  const positive = tone === "positive";
  return (
    <div
      className={`mb-2 flex items-start gap-3 rounded-[10px] border border-line bg-surface px-3.5 py-3.5 ${
        positive ? "border-l-2 border-l-cool" : "border-l-2 border-l-accent"
      }`}
    >
      <span
        className={`pt-0.5 font-mono text-[13px] font-semibold ${
          positive ? "text-cool" : "text-accent"
        }`}
        aria-hidden
      >
        {glyph ?? (positive ? "↑" : "!")}
      </span>
      <div className="min-w-0">
        <p className="font-sans text-[13px] leading-[1.5] text-text">{text}</p>
        {caption ? (
          <span className="mt-[7px] block font-mono text-[9.5px] font-medium uppercase tracking-[0.09em] text-dim">
            {caption}
          </span>
        ) : null}
      </div>
    </div>
  );
}
