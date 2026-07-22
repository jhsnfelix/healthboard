"use client";
import type { Source } from "@/lib/normalized/types";
import type { ConnectionView } from "@/lib/queries/dashboard";
import { ConnectionPanel } from "@/components/connection-panel";
import { SignOutButton } from "@/components/sign-out-button";

/** Account + connections tab. */
export function YouTab({
  email,
  connections,
  configured,
}: {
  email?: string | null;
  connections: ConnectionView[];
  configured: Source[];
}) {
  return (
    <div className="space-y-4 pt-2">
      <h1 className="mb-1 px-0.5 font-sans text-[22px] font-black tracking-[-0.02em] text-text">
        You
      </h1>

      <div className="flex items-center justify-between gap-3 rounded-card border border-line bg-surface px-4 py-4">
        <div className="min-w-0">
          <div className="font-mono text-[9px] font-medium uppercase tracking-[0.12em] text-dim">
            Signed in as
          </div>
          <div className="mt-1 truncate font-sans text-sm font-medium text-text">
            {email ?? "—"}
          </div>
        </div>
        <SignOutButton />
      </div>

      <ConnectionPanel connections={connections} configured={configured} />
    </div>
  );
}
