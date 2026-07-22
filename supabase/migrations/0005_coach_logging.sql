-- AI Coach v3 — Phase 2: subjective session logging + proactive prompting.
--
--   * session_log holds the athlete's own read on a session (RPE + feel). It is
--     GROUND TRUTH: extraction may fill rpe_estimate/flags/sentiment, but a
--     user-stated rpe or flag is never overwritten (tracked in user_overrides).
--   * coach_prompt is the proactive question queue — at most ONE per group
--     (unique constraint), rate-limited and quiet-hours-aware in code.
--   * coach_settings tunes prompt volume + quiet hours per user.

create table if not exists public.session_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  activity_group_id uuid references public.activity_group (id) on delete set null,
  raw_text text,
  -- User-stated RPE (authoritative) vs model-estimated RPE (best-effort).
  rpe numeric check (rpe is null or (rpe >= 0 and rpe <= 10)),
  rpe_estimate numeric check (rpe_estimate is null or (rpe_estimate >= 0 and rpe_estimate <= 10)),
  flags jsonb not null default '[]'::jsonb,
  sentiment text check (sentiment in ('positive', 'neutral', 'negative')),
  source text not null default 'text' check (source in ('text', 'taps')),
  extraction_confidence numeric,
  -- Which fields the user set explicitly, so extraction never clobbers them.
  user_overrides jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists session_log_user_created_idx
  on public.session_log (user_id, created_at desc);
create unique index if not exists session_log_group_uniq
  on public.session_log (activity_group_id)
  where activity_group_id is not null;

drop trigger if exists session_log_updated_at on public.session_log;
create trigger session_log_updated_at
  before update on public.session_log
  for each row execute function public.set_updated_at();

create table if not exists public.coach_prompt (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  activity_group_id uuid not null references public.activity_group (id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'answered', 'dismissed', 'skipped')),
  kind text not null default 'feel' check (kind in ('feel', 'one_or_two')),
  question text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, activity_group_id)
);

create index if not exists coach_prompt_user_status_idx
  on public.coach_prompt (user_id, status, created_at desc);

drop trigger if exists coach_prompt_updated_at on public.coach_prompt;
create trigger coach_prompt_updated_at
  before update on public.coach_prompt
  for each row execute function public.set_updated_at();

create table if not exists public.coach_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  max_prompts_per_day integer not null default 3,
  quiet_hours_start integer not null default 22,
  quiet_hours_end integer not null default 7,
  tz_offset_minutes integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists coach_settings_updated_at on public.coach_settings;
create trigger coach_settings_updated_at
  before update on public.coach_settings
  for each row execute function public.set_updated_at();

alter table public.session_log enable row level security;
alter table public.coach_prompt enable row level security;
alter table public.coach_settings enable row level security;

drop policy if exists session_log_owner on public.session_log;
create policy session_log_owner on public.session_log
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists coach_prompt_owner on public.coach_prompt;
create policy coach_prompt_owner on public.coach_prompt
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists coach_settings_owner on public.coach_settings;
create policy coach_settings_owner on public.coach_settings
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
