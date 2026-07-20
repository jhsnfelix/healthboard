"use client";
import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { clientEnv } from "@/lib/env";
import type { Database } from "@/lib/db/types";

let browserSingleton: SupabaseClient<Database> | null = null;

/** Browser-side Supabase client (anon key, RLS-scoped) for auth flows. */
export function getBrowserDb(): SupabaseClient<Database> {
  if (browserSingleton) return browserSingleton;
  browserSingleton = createBrowserClient<Database>(
    clientEnv.NEXT_PUBLIC_SUPABASE_URL!,
    clientEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
  return browserSingleton;
}
