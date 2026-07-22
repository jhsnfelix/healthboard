import type { ReactNode } from "react";

/**
 * Section eyebrow: mono uppercase title with wide tracking and an optional
 * right-aligned action (e.g. a "14d ›" range link).
 */
export function SectionHeader({
  title,
  action,
}: {
  title: string;
  action?: ReactNode;
}) {
  return (
    <div className="mx-0.5 mb-2.5 mt-6 flex items-baseline justify-between">
      <h3 className="font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
        {title}
      </h3>
      {action ? (
        <span className="font-sans text-[11.5px] font-medium text-dim">
          {action}
        </span>
      ) : null}
    </div>
  );
}
