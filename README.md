# Personal Fitness Hub

One trustworthy view of your body's data — recovery, sleep, and training from
**WHOOP**, **Oura**, and **Strava**, normalized into a single daily view.

This is a private, single-user data aggregator. It pulls each source over OAuth,
normalizes everything into one schema, deduplicates activities recorded by
multiple devices, and renders a dense, dark "instrument panel" dashboard. It is
**not** a coaching engine, a social platform, or a mobile app.

---

## Architecture

Five independent domains; the UI only ever reads the normalized store.

```
Provider APIs ──(only the adapters touch these)
   │
   ▼
┌─────────────────┐   ┌──────────────────┐   ┌────────────────────┐
│ Provider        │   │ Auth & token     │   │ Sync engine        │
│ adapters        │──▶│ vault            │◀──│ (watermarks,       │
│ whoop/oura/     │   │ (AES-256-GCM,    │   │  backoff, upsert,  │
│ strava          │   │  auto-refresh)   │   │  dedup, reporting) │
└─────────────────┘   └──────────────────┘   └─────────┬──────────┘
                                                        │ writes
                                                        ▼
                                              ┌────────────────────┐
                                              │ Normalized store    │
                                              │ (Postgres/Supabase) │
                                              └─────────┬──────────┘
                                                        │ reads only
                                                        ▼
                                              ┌────────────────────┐
                                              │ Dashboard UI (SSR)  │
                                              └────────────────────┘
```

- **Adapters are the only code that touches external APIs.** The sync engine and
  UI never call a provider directly.
- **The normalized store is the single source of truth for the UI.** Dashboard
  first paint reads from the local DB with no provider calls on the request path.
- Every synced record keeps `source`, `source_id`, and `raw_payload` (JSONB) so
  re-normalization is possible without re-fetching.

### `ProviderAdapter` interface

Every source implements the same contract (`src/lib/providers/types.ts`), so
adding a source (a future Apple Health device-bridge or Lifesum file-import) is
just one more adapter — no app-logic changes.

```ts
interface ProviderAdapter {
  readonly source: Source;         // "whoop" | "oura" | "strava"
  readonly scopes: string[];
  isConfigured(): boolean;         // client id/secret present?
  authorizeUrl(state): string;     // OAuth consent redirect
  exchangeCode(code): Promise<TokenSet>;
  refresh(refreshToken): Promise<TokenSet>;   // rotates refresh token where applicable
  syncSince(ctx): Promise<SyncResult>;        // fetch + normalize since watermark; idempotent
  revoke?(accessToken): Promise<void>;        // best-effort remote revoke on disconnect
}
```

Adapters normalize at the boundary (kJ→kcal ÷4.184, ms→s, meters canonical) and
validate every payload with Zod (`schemas.ts`). Shared HTTP/backoff/pagination
utilities live in `src/lib/providers/http.ts`.

### Normalized schema

See `supabase/migrations/0001_init.sql`. Highlights:

| Table                 | Grain / key                              | Notes |
|-----------------------|------------------------------------------|-------|
| `provider_connection` | `(user_id, source)`                      | Encrypted tokens, status, last sync |
| `sync_state`          | `(user_id, source, datatype)`            | Per-datatype watermark + last run status |
| `daily_summary`       | `(user_id, source, summary_date)`        | Recovery/HRV/RHR/sleep stages/strain/vitals — all nullable |
| `activity`            | `(user_id, source, source_id)`           | Sport/duration/distance/HR/energy/zones + dedup flags |
| `user_settings`       | `user_id`                                | `source_priority` drives dedup primary selection |

Scores are **never averaged across sources** — one row per source per day,
shown side by side with badges. Activities recorded by multiple devices are
detected by >80% time overlap, grouped, and one primary is picked by source
priority; **both rows are kept** (the non-primary is flagged `is_duplicate`).
All timestamps are stored UTC with the original offset in `tz_offset_minutes`.
RLS restricts every table to its owner; the sync engine uses the service role.

---

## Setup

1. **Install**

   ```bash
   npm install
   ```

2. **Environment** — copy `.env.example` to `.env.local` and fill in:
   - Supabase URL + anon key + **service-role key** (server-only).
   - `TOKEN_ENCRYPTION_KEY` — `openssl rand -base64 32`.
   - Provider OAuth client id/secret for each source you want to connect.
   - Set each provider's redirect URI to
     `${NEXT_PUBLIC_APP_URL}/api/connections/<source>/callback`.

3. **Database** — apply the migration to your project, either:
   - Paste `supabase/migrations/0001_init.sql` into the Supabase SQL editor, **or**
   - Run the included runner with a direct connection string:

     ```bash
     SUPABASE_DB_URL="postgresql://postgres:<password>@db.<ref>.supabase.co:5432/postgres" \
       npm run db:migrate
     ```

4. **Run**

   ```bash
   npm run dev
   ```

5. Sign in with a magic link, connect a source, and hit **Sync now**. Schedule
   background sync by hitting `GET/POST /api/cron/sync` (guard with
   `SYNC_CRON_SECRET`) every 1–3 hours from Vercel Cron or a VPS crontab.

### Staying signed in

The app is built to sign you in once and keep you in: auth cookies use the
`@supabase/ssr` ~400-day `maxAge` (see `src/lib/db/cookies.ts`), `src/proxy.ts`
refreshes the session on every navigation and gates unauthenticated pages to
`/login?next=…`, and `SessionKeepAlive` refreshes the token the moment a
backgrounded tab/PWA is reopened. For this to hold, the Supabase project's
**Auth → Sessions** settings must not impose a short "time-box" or inactivity
timeout, and refresh-token rotation should keep a small reuse interval so a
reopened offline client can still rotate its token. `NEXT_PUBLIC_APP_URL` must
exactly match the deployed origin, or the magic-link `emailRedirectTo` will
fail the code exchange and bounce back to `/login`.

---

## Provider notes / assumptions

- **WHOOP** (v2): a "day" is assembled from a cycle (strain) + linked recovery
  (HRV/RHR/recovery) + sleep (stages). `PENDING_SCORE`/`UNSCORABLE` records are
  stored and re-fetched on later syncs (a 3-day lookback) so scores fill in.
  Cursor pagination via `nextToken`, `limit=25`.
- **Oura** (v2): daily endpoints are keyed by local `day`; readiness + main
  sleep period + SpO2 are merged. Oura has no "strain" concept (left null).
- **Strava** (v3): short-lived access tokens + **rotating** refresh tokens;
  `expires_at` is epoch seconds. Summary activities only (no per-activity detail
  calls) to respect the strict rate limits (100/15min, 1000/day). Strava has no
  recovery/sleep, so it contributes activities only.

Out of scope for MVP (by design, added later as adapters): **Apple Health** (no
web API — needs a device bridge / file import) and **Lifesum** (no public API).

---

## Testing

```bash
npm test        # vitest: normalization, dedup, unit conversion, backoff,
                # token refresh, upsert idempotency
npm run typecheck
npm run lint
```

## Tech

Next.js (App Router) · TypeScript (strict) · Supabase/Postgres · Zod ·
TanStack Query · Recharts · Tailwind CSS.
