"use client";
import { useState } from "react";
import type { EvidenceTier } from "@/lib/db/types";
import { Button, EvidenceBadge } from "@/components/ui";
import { openCoach } from "@/components/coach-open";

/**
 * The coach's morning note on the briefing. Presentation-only actions: "Add to
 * plan" opens the Coach chat (where real proposals are approved); "Not today"
 * dismisses the note for this view. No backend mutation happens here.
 */
export function CoachNoteCard({
  note,
  tier,
}: {
  note: string;
  tier: EvidenceTier | null;
}) {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;

  return (
    <div className="rounded-card border border-line bg-surface-2 px-4 py-[18px]">
      <div className="mb-3 flex items-center gap-2.5">
        <span className="grid h-[27px] w-[27px] shrink-0 place-items-center rounded-[9px] bg-accent font-sans text-[13px] font-black text-white">
          C
        </span>
        <span className="font-sans text-[13.5px] font-bold tracking-[-0.01em] text-text">
          Coach
        </span>
        {tier ? (
          <span className="ml-auto">
            <EvidenceBadge tier={tier} />
          </span>
        ) : null}
      </div>
      <p className="font-sans text-[13.5px] leading-[1.62] text-[#D2D2E0]">{note}</p>
      <div className="mt-4 flex gap-2">
        <Button onClick={() => setDismissed(true)}>Not today</Button>
        <Button variant="primary" onClick={() => openCoach()}>
          Add to plan
        </Button>
      </div>
    </div>
  );
}
