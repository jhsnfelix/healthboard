-- AI Coach v3 — Phase 1: cross-sport normalization + activity groups.
--
--   * activity.load_model classifies each workout so load math NEVER sums
--     incompatible efforts (a 90-min endurance ride vs a 45-min lifting session).
--   * activity_group is the ONLY activity shape the coach reads: one row per
--     deduped session (a primary activity + any cross-source duplicates), so the
--     coach never double-counts the same workout recorded by two devices.
--   * Groups are keyed by (user_id, primary_activity_id) so their id — and any
--     prompt/log linked to it — stays stable across dedup rebuilds.

-- Load model on the raw activity (classified from sport_type at group rebuild).
alter table public.activity
  add column if not exists load_model text
    check (load_model in ('endurance', 'intermittent', 'strength', 'skill_low_load'));

-- ---------------------------------------------------------------------------
-- Deduped session groups — the coach's unit of "a workout"
-- ---------------------------------------------------------------------------
create table if not exists public.activity_group (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  start_time timestamptz not null,
  end_time timestamptz,
  sport_type text,
  sport_family text,
  load_model text
    check (load_model in ('endurance', 'intermittent', 'strength', 'skill_low_load')),
  primary_activity_id uuid not null references public.activity (id) on delete cascade,
  member_ids uuid[] not null default array[]::uuid[],
  source_count integer not null default 1,
  -- 'low' when overlap was ambiguous (near-miss merge or possible split session);
  -- the proactive prompt then asks "one session or two?" instead of feel/RPE.
  dedup_confidence text not null default 'high'
    check (dedup_confidence in ('high', 'low')),
  -- When the proactive prompter last enqueued a question for this group (once only).
  prompted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, primary_activity_id)
);

create index if not exists activity_group_user_start_idx
  on public.activity_group (user_id, start_time desc);

drop trigger if exists activity_group_updated_at on public.activity_group;
create trigger activity_group_updated_at
  before update on public.activity_group
  for each row execute function public.set_updated_at();

alter table public.activity_group enable row level security;

drop policy if exists activity_group_owner on public.activity_group;
create policy activity_group_owner on public.activity_group
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
