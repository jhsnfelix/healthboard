"use client";
import type { ReactNode } from "react";

export type TabId = "today" | "trends" | "plan" | "you";

const TABS: { id: TabId; label: string; icon: ReactNode }[] = [
  {
    id: "today",
    label: "Today",
    icon: <path d="M3 12h4l3 8 4-16 3 8h4" />,
  },
  {
    id: "trends",
    label: "Trends",
    icon: <path d="M3 17V9M9 17V5M15 17v-6M21 17v-9" />,
  },
  {
    id: "plan",
    label: "Plan",
    icon: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M8 3v4M16 3v4M3 11h18" />
      </>
    ),
  },
  {
    id: "you",
    label: "You",
    icon: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21c0-4 4-6 8-6s8 2 8 6" />
      </>
    ),
  },
];

/** Bottom navigation: four tabs, active one tinted violet, blurred bar. */
export function BottomTabBar({
  active,
  onChange,
}: {
  active: TabId;
  onChange: (t: TabId) => void;
}) {
  return (
    <nav className="pointer-events-auto flex items-center border-t border-line bg-bg/95 px-1.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-0 backdrop-blur-xl">
      {TABS.map((t) => {
        const on = t.id === active;
        return (
          <button
            key={t.id}
            onClick={() => onChange(t.id)}
            aria-current={on ? "page" : undefined}
            className={`flex flex-1 flex-col items-center gap-1.5 pt-3 font-mono text-[9.5px] font-medium uppercase tracking-[0.07em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
              on ? "text-text" : "text-dim"
            }`}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              className={`h-[19px] w-[19px] ${on ? "text-accent opacity-100" : "opacity-70"}`}
              aria-hidden
            >
              {t.icon}
            </svg>
            {t.label}
          </button>
        );
      })}
    </nav>
  );
}
