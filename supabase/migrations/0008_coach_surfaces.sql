-- AI Coach v3 — Phase 5: surfaces + cost controls.
--
--   * coach_daily_note is a short, generated "coach's note" for the Daily
--     Briefing, produced after computeDerived (non-fatal, like derived).
--   * coach_athlete_context holds a rolling summary of older chat so long
--     conversations don't re-send full history to the model.

create table if not exists public.coach_daily_note (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  note text,
  evidence_tier text
    check (evidence_tier in ('established', 'reasonable', 'speculative')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);

drop trigger if exists coach_daily_note_updated_at on public.coach_daily_note;
create trigger coach_daily_note_updated_at
  before update on public.coach_daily_note
  for each row execute function public.set_updated_at();

create table if not exists public.coach_athlete_context (
  user_id uuid primary key references auth.users (id) on delete cascade,
  summary text,
  updated_at timestamptz not null default now()
);

drop trigger if exists coach_athlete_context_updated_at on public.coach_athlete_context;
create trigger coach_athlete_context_updated_at
  before update on public.coach_athlete_context
  for each row execute function public.set_updated_at();

alter table public.coach_daily_note enable row level security;
alter table public.coach_athlete_context enable row level security;

drop policy if exists coach_daily_note_owner on public.coach_daily_note;
create policy coach_daily_note_owner on public.coach_daily_note
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists coach_athlete_context_owner on public.coach_athlete_context;
create policy coach_athlete_context_owner on public.coach_athlete_context
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
