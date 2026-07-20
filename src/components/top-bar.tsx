import Link from "next/link";
import { Activity } from "lucide-react";
import { SyncButton } from "@/components/sync-button";
import { SignOutButton } from "@/components/sign-out-button";

export function TopBar({ email }: { email?: string | null }) {
  return (
    <header className="sticky top-0 z-20 border-b border-border bg-bg/85 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-border-strong bg-panel">
            <Activity size={17} className="text-accent" />
          </span>
          <div className="hidden flex-col leading-tight sm:flex">
            <span className="text-sm font-semibold text-text">
              Your day, all sources
            </span>
            <span className="text-[11px] text-text-faint">
              Recovery · sleep · training — one view
            </span>
          </div>
        </Link>

        <div className="flex items-center gap-2 sm:gap-3">
          <SyncButton />
          {email ? (
            <span className="hidden text-xs text-text-faint md:inline">
              {email}
            </span>
          ) : null}
          <SignOutButton />
        </div>
      </div>
    </header>
  );
}
