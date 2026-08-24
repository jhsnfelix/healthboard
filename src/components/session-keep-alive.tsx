"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getBrowserDb } from "@/lib/db/browser";
import { clientEnv } from "@/lib/env";

/**
 * Keeps the client session fresh so the user signs in once and stays in.
 *
 * - Re-syncs the SSR tree when the token rotates (`router.refresh()`), and
 *   bounces to /login the moment the session ends.
 * - Drives auto-refresh off tab visibility: a home-screen/PWA install that was
 *   backgrounded for hours refreshes its token the instant it's reopened,
 *   instead of serving an expired one on first paint.
 *
 * Renders nothing.
 */
export function SessionKeepAlive() {
  const router = useRouter();

  useEffect(() => {
    const configured = Boolean(
      clientEnv.NEXT_PUBLIC_SUPABASE_URL &&
        clientEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    );
    if (!configured) return;

    const supabase = getBrowserDb();

    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "TOKEN_REFRESHED" || event === "SIGNED_IN") {
        router.refresh();
      } else if (event === "SIGNED_OUT") {
        if (window.location.pathname !== "/login") {
          router.replace("/login");
        }
      }
    });

    function onVisibility() {
      if (document.visibilityState === "visible") {
        supabase.auth.startAutoRefresh();
      } else {
        supabase.auth.stopAutoRefresh();
      }
    }
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      sub.subscription.unsubscribe();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [router]);

  return null;
}
