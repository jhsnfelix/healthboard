-- Withings integration + body-composition store.
--
--   * Adds 'withings' as an allowed source across every table's CHECK.
--   * Adds a 'body' datatype so sync watermarks can track weigh-ins.
--   * Introduces body_measurement: one row per (user, source, measure group),
--     event-timed (a weigh-in) rather than a per-calendar-day rollup. Masses in
--     kilograms, ratios in percent; any metric a device omits stays null.

-- ---------------------------------------------------------------------------
-- Widen source / datatype CHECK constraints to include Withings + body.
-- (The initial migration created these as unnamed CHECKs, which Postgres names
--  <table>_<column>_check; drop and recreate them with the expanded set.)
-- ---------------------------------------------------------------------------
alter table public.provider_connection
  drop constraint provider_connection_source_check,
  add constraint provider_connection_source_check
    check (source in ('whoop', 'oura', 'strava', 'withings'));

alter table public.sync_state
  drop constraint sync_state_source_check,
  add constraint sync_state_source_check
    check (source in ('whoop', 'oura', 'strava', 'withings'));

alter table public.sync_state
  drop constraint sync_state_datatype_check,
  add constraint sync_state_datatype_check
    check (datatype in ('daily', 'activity', 'body'));

alter table public.daily_summary
  drop constraint daily_summary_source_check,
  add constraint daily_summary_source_check
    check (source in ('whoop', 'oura', 'strava', 'withings'));

alter table public.activity
  drop constraint activity_source_check,
  add constraint activity_source_check
    check (source in ('whoop', 'oura', 'strava', 'withings'));

-- ---------------------------------------------------------------------------
-- Body composition — one row per (user, source, source_id = measure group)
-- ---------------------------------------------------------------------------
create table public.body_measurement (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  source text not null check (source in ('whoop', 'oura', 'strava', 'withings')),
  source_id text not null,
  measured_at timestamptz not null,
  weight_kg numeric,
  fat_mass_kg numeric,
  fat_free_mass_kg numeric,
  fat_ratio_pct numeric,
  muscle_mass_kg numeric,
  bone_mass_kg numeric,
  hydration_kg numeric,
  visceral_fat numeric,
  bmr_kcal numeric,
  metabolic_age numeric,
  height_m numeric,
  pulse_bpm numeric,
  tz_offset_minutes integer,
  raw_payload jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, source, source_id)
);

create index body_measurement_user_measured_idx
  on public.body_measurement (user_id, measured_at desc);

create trigger body_measurement_updated_at
  before update on public.body_measurement
  for each row execute function public.set_updated_at();

alter table public.body_measurement enable row level security;

create policy body_measurement_owner on public.body_measurement
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
