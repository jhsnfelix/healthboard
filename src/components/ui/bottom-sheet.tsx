"use client";
import { useEffect } from "react";
import type { ReactNode } from "react";

/**
 * A bottom sheet: dimmed backdrop over the page, sheet slides up from the
 * bottom with a grabber and large rounded top corners. Escape / backdrop tap
 * dismiss. Presentation shell only — content and actions come from callers.
 */
export function BottomSheet({
  open,
  onClose,
  children,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      <button
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 bg-black/60 backdrop-blur-[1px]"
      />
      <div
        role="dialog"
        aria-modal="true"
        className="fade-in relative mx-auto w-full max-w-[440px] rounded-t-sheet border-t border-line bg-bg px-4 pb-[max(1.6rem,env(safe-area-inset-bottom))] pt-3.5 shadow-[0_-22px_52px_rgba(0,0,0,0.6)]"
      >
        <div className="mx-auto mb-4 h-1 w-9 rounded-full bg-line" aria-hidden />
        {children}
      </div>
    </div>
  );
}
