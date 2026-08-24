import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { clientEnv, serverEnv } from "@/lib/env";
import { AUTH_COOKIE_OPTIONS } from "@/lib/db/cookies";
import type { Database } from "@/lib/db/types";

export type Db = SupabaseClient<Database>;

/**
 * Request-scoped client bound to the user's auth cookie. Subject to RLS, so it
 * only ever sees the signed-in user's rows. Use this in Server Components,
 * Route Handlers, and Server Actions for user-facing reads/writes.
 */
export async function getServerDb(): Promise<Db> {
  const cookieStore = await cookies();
  return createServerClient<Database>(
    clientEnv.NEXT_PUBLIC_SUPABASE_URL!,
    clientEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions: AUTH_COOKIE_OPTIONS,
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (toSet) => {
          try {
            for (const { name, value, options } of toSet) {
              cookieStore.set(name, value, options);
            }
          } catch {
            // set() throws in Server Components; safe to ignore because the
            // middleware refreshes the session cookie on navigation.
          }
        },
      },
    },
  );
}

let adminSingleton: Db | null = null;

/**
 * Service-role client that BYPASSES RLS. Only for trusted server code (the sync
 * engine and token vault). Never expose this to a request that isn't already
 * scoped to a specific user_id.
 */
export function getAdminDb(): Db {
  if (adminSingleton) return adminSingleton;
  adminSingleton = createClient<Database>(
    clientEnv.NEXT_PUBLIC_SUPABASE_URL!,
    serverEnv().SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  return adminSingleton;
}
