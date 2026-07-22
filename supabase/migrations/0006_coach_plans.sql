-- AI Coach v3 — Phase 3: training plans, versions, proposals, chat log.
--
--   * training_plan is a single active pointer per user; training_plan_version
--     stores the rolling 7-day session list. The coach NEVER writes versions
--     directly — it emits proposals, and only an approved proposal creates a new
--     version (reversible by re-activating a prior version number).
--   * plan_proposal is the approval queue; every proposal carries the citations
--     that justify it and an evidence tier.
--   * coach_chat_message is the durable chat transcript (with the structured turn
--     stored alongside the assistant text for auditing citations).

create table if not exists public.training_plan (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  active_version integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id)
);

drop trigger if exists training_plan_updated_at on public.training_plan;
create trigger training_plan_updated_at
  before update on public.training_plan
  for each row execute function public.set_updated_at();

create table if not exists public.training_plan_version (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.training_plan (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  version integer not null,
  sessions jsonb not null default '[]'::jsonb,
  created_by text not null default 'user' check (created_by in ('user', 'coach')),
  note text,
  created_at timestamptz not null default now(),
  unique (plan_id, version)
);

create index if not exists training_plan_version_plan_idx
  on public.training_plan_version (plan_id, version desc);

create table if not exists public.plan_proposal (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'expired')),
  summary text not null,
  changes jsonb not null default '[]'::jsonb,
  citations jsonb not null default '[]'::jsonb,
  evidence_tier text check (evidence_tier in ('established', 'reasonable', 'speculative')),
  applied_version integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists plan_proposal_user_status_idx
  on public.plan_proposal (user_id, status, created_at desc);

drop trigger if exists plan_proposal_updated_at on public.plan_proposal;
create trigger plan_proposal_updated_at
  before update on public.plan_proposal
  for each row execute function public.set_updated_at();

create table if not exists public.coach_chat_message (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null,
  turn jsonb,
  created_at timestamptz not null default now()
);

create index if not exists coach_chat_message_user_created_idx
  on public.coach_chat_message (user_id, created_at desc);

alter table public.training_plan enable row level security;
alter table public.training_plan_version enable row level security;
alter table public.plan_proposal enable row level security;
alter table public.coach_chat_message enable row level security;

drop policy if exists training_plan_owner on public.training_plan;
create policy training_plan_owner on public.training_plan
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists training_plan_version_owner on public.training_plan_version;
create policy training_plan_version_owner on public.training_plan_version
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists plan_proposal_owner on public.plan_proposal;
create policy plan_proposal_owner on public.plan_proposal
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists coach_chat_message_owner on public.coach_chat_message;
create policy coach_chat_message_owner on public.coach_chat_message
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
