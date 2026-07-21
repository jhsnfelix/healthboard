-- Cross-source derived metrics — the compute layer behind the Daily Briefing.
--
--   * One row per (user, day). Populated by the derived-compute step that runs
--     after each sync, NOT at request time, so the dashboard stays fast.
--   * Everything here JOINS >=2 sources: readiness blends WHOOP recovery with
--     Strava load and body-signal flags; ACWR is Strava load vs its own history;
--     baselines/EWMA express each value "vs. your normal".
--   * Only the most recent day carries flags/insights (today's briefing);
--     historical rows keep the series data used by the charts.

create table public.derived_daily (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,

  -- Synthesized readiness (0-100) + one generated plain-language sentence.
  readiness numeric,
  readiness_sentence text,
  headline text,

  -- Recovery / autonomic signals with their rolling personal baselines.
  recovery numeric,
  recovery_baseline numeric,
  hrv_ms numeric,
  hrv_baseline numeric,
  rhr numeric,
  rhr_baseline numeric,
  sleep_hours numeric,
  sleep_baseline numeric,
  strain numeric,

  -- Training load (Strava) + acute:chronic workload ratio.
  training_load numeric,
  load_acute numeric,
  load_chronic numeric,
  acwr numeric,

  -- Body composition, raw + EWMA-smoothed.
  weight_kg numeric,
  weight_ewma numeric,
  body_fat_pct numeric,
  body_fat_ewma numeric,

  -- Auto-detected patterns for the latest day.
  flags jsonb not null default '[]'::jsonb,
  insights jsonb not null default '[]'::jsonb,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, day)
);

create index derived_daily_user_day_idx
  on public.derived_daily (user_id, day desc);

create trigger derived_daily_updated_at
  before update on public.derived_daily
  for each row execute function public.set_updated_at();

alter table public.derived_daily enable row level security;

create policy derived_daily_owner on public.derived_daily
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
