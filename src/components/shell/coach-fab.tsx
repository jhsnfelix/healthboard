"use client";

/**
 * Floating coach button, column-aligned above the tab bar. Shows an unread
 * badge for pending prompts/proposals. The single entry point into the chat.
 */
export function CoachFab({
  count,
  onClick,
}: {
  count: number;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      aria-label="Open coach"
      className="pointer-events-auto absolute bottom-full right-4 mb-4 grid h-[54px] w-[54px] place-items-center rounded-fab bg-accent font-sans text-[19px] font-black text-white shadow-[0_8px_26px_rgba(139,92,246,0.4)] transition hover:bg-accent-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
    >
      C
      {count > 0 ? (
        <span className="absolute -right-1 -top-1 grid h-[17px] min-w-[17px] place-items-center rounded-full border-2 border-bg bg-alert px-1 font-mono text-[9px] font-semibold text-white">
          {count}
        </span>
      ) : null}
    </button>
  );
}
