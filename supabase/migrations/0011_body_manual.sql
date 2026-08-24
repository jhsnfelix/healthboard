-- Manual body-composition entry + tape measurements.
--
--   * Adds 'manual' as an allowed body_measurement source so hand-entered
--     weigh-ins share one series with Withings and flow through every existing
--     chart/query unchanged.
--   * Adds muscle_ratio_pct (percent, to complement muscle_mass_kg) and a free
--     note to body_measurement.
--   * Introduces body_circumference: event-timed tape measurements (cm) for a
--     recomposition view — waist/chest/hips and per-limb girths.

-- ---------------------------------------------------------------------------
-- Allow manual weigh-ins alongside device syncs.
-- ---------------------------------------------------------------------------
alter table public.body_measurement
  drop constraint if exists body_measurement_source_check,
  add constraint body_measurement_source_check
    check (source in ('whoop', 'oura', 'strava', 'withings', 'manual'));

alter table public.body_measurement
  add column if not exists muscle_ratio_pct numeric,
  add column if not exists note text;

-- ---------------------------------------------------------------------------
-- Tape measurements — one row per (user, source, source_id = entry).
-- Centimeters; any field left blank stays null.
-- ---------------------------------------------------------------------------
create table if not exists public.body_circumference (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  source text not null default 'manual'
    check (source in ('manual', 'withings')),
  source_id text not null,
  measured_at timestamptz not null,
  waist_cm numeric,
  chest_cm numeric,
  hips_cm numeric,
  neck_cm numeric,
  left_arm_cm numeric,
  right_arm_cm numeric,
  left_thigh_cm numeric,
  right_thigh_cm numeric,
  tz_offset_minutes integer,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, source, source_id)
);

create index if not exists body_circumference_user_measured_idx
  on public.body_circumference (user_id, measured_at desc);

drop trigger if exists body_circumference_updated_at on public.body_circumference;
create trigger body_circumference_updated_at
  before update on public.body_circumference
  for each row execute function public.set_updated_at();

alter table public.body_circumference enable row level security;

drop policy if exists body_circumference_owner on public.body_circumference;
create policy body_circumference_owner on public.body_circumference
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
