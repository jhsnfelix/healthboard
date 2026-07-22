import type { EvidenceTier } from "@/lib/db/types";

/** Evidence-tier chip. Cyan = established, violet = reasonable, amber = speculative. */
const TIER_STYLE: Record<EvidenceTier, string> = {
  established: "bg-cool/15 text-cool",
  reasonable: "bg-accent/15 text-accent",
  speculative: "bg-warn/15 text-warn",
};

export function EvidenceBadge({ tier }: { tier: EvidenceTier }) {
  return (
    <span
      className={`rounded font-mono text-[8px] font-medium uppercase tracking-[0.11em] ${TIER_STYLE[tier]} px-[7px] py-[5px]`}
    >
      {tier}
    </span>
  );
}
