"use client";
import type { ReactNode } from "react";

export type TabId = "today" | "trends" | "notifications" | "plan" | "you";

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
    id: "notifications",
    label: "Inbox",
    icon: (
      <>
        <path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
        <path d="M13.73 21a2 2 0 0 1-3.46 0" />
      </>
    ),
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

/** Bottom navigation: five tabs, active one tinted violet, blurred bar. The
 * Inbox tab carries an unread badge for pending activity prompts. */
export function BottomTabBar({
  active,
  onChange,
  badges,
}: {
  active: TabId;
  onChange: (t: TabId) => void;
  badges?: Partial<Record<TabId, number>>;
}) {
  return (
    <nav className="pointer-events-auto flex items-center border-t border-line bg-bg/95 px-1.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-0 backdrop-blur-xl">
      {TABS.map((t) => {
        const on = t.id === active;
        const badge = badges?.[t.id] ?? 0;
        return (
          <button
            key={t.id}
            onClick={() => onChange(t.id)}
            aria-current={on ? "page" : undefined}
            className={`flex flex-1 flex-col items-center gap-1.5 pt-3 font-mono text-[9.5px] font-medium uppercase tracking-[0.07em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
              on ? "text-text" : "text-dim"
            }`}
          >
            <span className="relative">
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
              {badge > 0 ? (
                <span className="absolute -right-2 -top-1.5 grid h-[15px] min-w-[15px] place-items-center rounded-full border-2 border-bg bg-alert px-1 font-mono text-[8px] font-semibold text-white">
                  {badge > 9 ? "9+" : badge}
                </span>
              ) : null}
            </span>
            {t.label}
          </button>
        );
      })}
    </nav>
  );
}
