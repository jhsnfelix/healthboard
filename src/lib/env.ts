import { z } from "zod";

/**
 * Centralized, validated environment access.
 *
 * - `clientEnv` holds only values safe to expose to the browser (NEXT_PUBLIC_*).
 * - `serverEnv()` validates server-only secrets lazily on first use so that
 *   client bundles never trip on missing server secrets, and so the app can
 *   still boot for pages that don't touch a given provider.
 *
 * Provider client secrets are intentionally optional: a source that isn't
 * configured simply can't be connected, and the rest of the app degrades
 * gracefully (see spec: "A failed/revoked connection degrades gracefully").
 */

const clientSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url().optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1).optional(),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
});

export const clientEnv = clientSchema.parse({
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
});

const serverSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  // 32-byte key, base64-encoded, used for AES-256-GCM token encryption.
  TOKEN_ENCRYPTION_KEY: z
    .string()
    .min(1, "TOKEN_ENCRYPTION_KEY is required (base64 of 32 random bytes)"),
  // Shared secret protecting the scheduled-sync endpoint from anonymous calls.
  SYNC_CRON_SECRET: z.string().min(1).optional(),

  WHOOP_CLIENT_ID: z.string().optional(),
  WHOOP_CLIENT_SECRET: z.string().optional(),
  OURA_CLIENT_ID: z.string().optional(),
  OURA_CLIENT_SECRET: z.string().optional(),
  STRAVA_CLIENT_ID: z.string().optional(),
  STRAVA_CLIENT_SECRET: z.string().optional(),
  WITHINGS_CLIENT_ID: z.string().optional(),
  WITHINGS_CLIENT_SECRET: z.string().optional(),

  // AI Coach (v3). Optional: without it the coach degrades to deterministic
  // behavior (no LLM calls) and the rest of the app is unaffected.
  OPENAI_API_KEY: z.string().optional(),
});

export type ServerEnv = z.infer<typeof serverSchema>;

let cachedServerEnv: ServerEnv | null = null;

export function serverEnv(): ServerEnv {
  if (cachedServerEnv) return cachedServerEnv;
  // Treat empty-string env vars (e.g. `SYNC_CRON_SECRET=` left blank in
  // .env.local) as unset, so optional fields validate as `undefined` rather
  // than failing `.min(1)` and breaking the whole parse.
  const sanitized = Object.fromEntries(
    Object.entries(process.env).map(([k, v]) => [k, v === "" ? undefined : v]),
  );
  const parsed = serverSchema.safeParse(sanitized);
  if (!parsed.success) {
    throw new Error(
      `Invalid server environment:\n${parsed.error.issues
        .map((i) => `  - ${i.path.join(".")}: ${i.message}`)
        .join("\n")}`,
    );
  }
  cachedServerEnv = parsed.data;
  return cachedServerEnv;
}

/** Absolute redirect URI for a provider's OAuth callback. */
export function oauthRedirectUri(provider: string): string {
  return `${clientEnv.NEXT_PUBLIC_APP_URL}/api/connections/${provider}/callback`;
}
