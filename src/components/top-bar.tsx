import Link from "next/link";
import { Activity } from "lucide-react";
import { SyncButton } from "@/components/sync-button";
import { SignOutButton } from "@/components/sign-out-button";

export function TopBar({ email }: { email?: string | null }) {
  return (
    <header className="sticky top-0 z-20 w-full max-w-[100vw] overflow-x-hidden border-b border-border bg-bg/85 backdrop-blur">
      <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-2 px-3 py-3 sm:gap-3 sm:px-6">
        <Link href="/" className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden sm:gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-strong bg-panel">
            <Activity size={17} className="text-accent" />
          </span>
          <div className="hidden min-w-0 flex-col leading-tight sm:flex">
            <span className="truncate text-sm font-semibold text-text">
              Your day, all sources
            </span>
            <span className="truncate text-[11px] text-text-faint">
              Recovery · sleep · training — one view
            </span>
          </div>
          <span className="truncate text-sm font-semibold text-text sm:hidden">
            Fitness Hub
          </span>
        </Link>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
          <SyncButton compact />
          {email ? (
            <span className="hidden max-w-[12rem] truncate text-xs text-text-faint md:inline">
              {email}
            </span>
          ) : null}
          <SignOutButton />
        </div>
      </div>
    </header>
  );
}
