"use client";
import { useEffect } from "react";

/**
 * Lightweight decoupled channel to open the Coach chat from anywhere (e.g. the
 * briefing's "Add to plan" button) without threading a callback through the
 * server-rendered tree. Uses a window CustomEvent.
 */
const COACH_OPEN_EVENT = "coach:open";

export function openCoach() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(COACH_OPEN_EVENT));
}

export function useCoachOpenListener(handler: () => void) {
  useEffect(() => {
    window.addEventListener(COACH_OPEN_EVENT, handler);
    return () => window.removeEventListener(COACH_OPEN_EVENT, handler);
  }, [handler]);
}
