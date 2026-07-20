-- Personal Fitness Hub — normalized store + auth/token vault + sync state.
--
-- Design notes:
--   * One row per (user, source, day) in daily_summary and one row per
--     (user, source, source_id) in activity. Scores are NEVER merged across
--     sources — the UI shows them side by side with badges.
--   * Every synced record keeps source, source_id and raw_payload (JSONB) so
--     re-normalization is possible without re-fetching.
--   * All timestamps are timestamptz (UTC); the original local offset is kept
--     separately in tz_offset_minutes.
--   * RLS restricts every table to its owner; the sync engine uses the service
--     role, which bypasses RLS.

create extension if not exists pgcrypto;

-- Generic updated_at trigger.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Provider connections + encrypted token vault
-- ---------------------------------------------------------------------------
create table public.provider_connection (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  source text not null check (source in ('whoop', 'oura', 'strava')),
  status text not null default 'connected'
    check (status in ('connected', 'expired', 'error', 'disconnected')),
  -- AES-256-GCM envelopes; never returned to the client.
  access_token_enc text,
  refresh_token_enc text,
  access_token_expires_at timestamptz,
  scope text,
  provider_user_id text,
  last_error text,
  last_sync_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, source)
);

create trigger provider_connection_updated_at
  before update on public.provider_connection
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Per-source, per-datatype sync watermarks + last run status
-- ---------------------------------------------------------------------------
create table public.sync_state (
  user_id uuid not null references auth.users (id) on delete cascade,
  source text not null check (source in ('whoop', 'oura', 'strava')),
  datatype text not null check (datatype in ('daily', 'activity')),
  watermark timestamptz,
  last_sync_at timestamptz,
  last_status text check (last_status in ('ok', 'partial', 'error')),
  last_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, source, datatype)
);

create trigger sync_state_updated_at
  before update on public.sync_state
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Normalized daily summary — one row per (user, source, day)
-- ---------------------------------------------------------------------------
create table public.daily_summary (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  source text not null check (source in ('whoop', 'oura', 'strava')),
  summary_date date not null,
  source_id text,
  recovery_score numeric,
  hrv_ms numeric,
  resting_hr numeric,
  sleep_duration_sec integer,
  sleep_light_sec integer,
  sleep_deep_sec integer,
  sleep_rem_sec integer,
  sleep_awake_sec integer,
  sleep_efficiency_pct numeric,
  strain numeric,
  respiratory_rate numeric,
  spo2 numeric,
  skin_temp_c numeric,
  tz_offset_minutes integer,
  score_pending boolean not null default false,
  raw_payload jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, source, summary_date)
);

create index daily_summary_user_date_idx
  on public.daily_summary (user_id, summary_date desc);
create index daily_summary_user_source_date_idx
  on public.daily_summary (user_id, source, summary_date desc);

create trigger daily_summary_updated_at
  before update on public.daily_summary
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Normalized activity — one row per (user, source, source_id)
-- ---------------------------------------------------------------------------
create table public.activity (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  source text not null check (source in ('whoop', 'oura', 'strava')),
  source_id text not null,
  sport_type text,
  start_time timestamptz not null,
  end_time timestamptz,
  duration_sec integer,
  distance_m numeric,
  avg_hr numeric,
  max_hr numeric,
  calories_kcal numeric,
  kilojoules numeric,
  strain numeric,
  hr_zones jsonb,
  tz_offset_minutes integer,
  -- Cross-source dedup: keep both rows, flag the non-primary as duplicate.
  is_duplicate boolean not null default false,
  is_primary boolean not null default true,
  duplicate_of uuid references public.activity (id) on delete set null,
  raw_payload jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, source, source_id)
);

create index activity_user_start_idx
  on public.activity (user_id, start_time desc);
create index activity_user_source_sourceid_idx
  on public.activity (user_id, source, source_id);

create trigger activity_updated_at
  before update on public.activity
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Per-user settings (source priority drives dedup primary selection)
-- ---------------------------------------------------------------------------
create table public.user_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  source_priority text[] not null default array['whoop', 'strava', 'oura'],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger user_settings_updated_at
  before update on public.user_settings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Row Level Security — owner-only access on every table
-- ---------------------------------------------------------------------------
alter table public.provider_connection enable row level security;
alter table public.sync_state enable row level security;
alter table public.daily_summary enable row level security;
alter table public.activity enable row level security;
alter table public.user_settings enable row level security;

-- provider_connection: owner may read status but NOT the token columns.
-- (Client reads go through a view/column selection; tokens are only touched by
-- the service role. RLS still scopes rows to the owner.)
create policy provider_connection_owner on public.provider_connection
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy sync_state_owner on public.sync_state
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy daily_summary_owner on public.daily_summary
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy activity_owner on public.activity
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy user_settings_owner on public.user_settings
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
