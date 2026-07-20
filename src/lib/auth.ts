import "server-only";
import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { getServerDb } from "@/lib/db/server";
import { clientEnv } from "@/lib/env";

/** True when Supabase client env is present (app is configured to run). */
export function isSupabaseConfigured(): boolean {
  return Boolean(
    clientEnv.NEXT_PUBLIC_SUPABASE_URL &&
      clientEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}

export async function getUser(): Promise<User | null> {
  if (!isSupabaseConfigured()) return null;
  const db = await getServerDb();
  const { data } = await db.auth.getUser();
  return data.user ?? null;
}

/** Redirect to /login when unauthenticated; returns the user otherwise. */
export async function requireUser(): Promise<User> {
  const user = await getUser();
  if (!user) redirect("/login");
  return user;
}
