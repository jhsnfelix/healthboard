-- AI Coach v3 — Phase 4: grounding knowledge base.
--
--   * kb_entry is the coach's evidence base. Every physiological claim must cite
--     a slug here; the citation validator rejects turns that don't.
--   * evidence_tier grades confidence (established > reasonable > speculative);
--     the coach must surface the LOWEST tier it relied on, and speculative hits
--     get a UI badge.
--   * user_id null = system seed (visible to everyone); user_id set = a user's
--     own extension (visible only to them).

create table if not exists public.kb_entry (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  title text not null,
  body text not null,
  evidence_tier text not null
    check (evidence_tier in ('established', 'reasonable', 'speculative')),
  tags text[] not null default array[]::text[],
  user_id uuid references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- System slugs are globally unique; user slugs are unique per user.
create unique index if not exists kb_entry_system_slug_uniq
  on public.kb_entry (slug) where user_id is null;
create unique index if not exists kb_entry_user_slug_uniq
  on public.kb_entry (user_id, slug) where user_id is not null;

drop trigger if exists kb_entry_updated_at on public.kb_entry;
create trigger kb_entry_updated_at
  before update on public.kb_entry
  for each row execute function public.set_updated_at();

alter table public.kb_entry enable row level security;

-- Owners manage their own entries; system entries (user_id null) are read-only
-- to everyone and only writable by the service role (which bypasses RLS).
drop policy if exists kb_entry_read on public.kb_entry;
create policy kb_entry_read on public.kb_entry
  for select using (user_id is null or auth.uid() = user_id);

drop policy if exists kb_entry_write on public.kb_entry;
create policy kb_entry_write on public.kb_entry
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- Seed system entries (idempotent on slug).
-- ---------------------------------------------------------------------------
insert into public.kb_entry (slug, title, body, evidence_tier, tags) values
  ('acwr-injury-risk',
   'Rapid load spikes raise injury risk',
   'A large jump in acute training load relative to the chronic average (acute:chronic workload ratio well above ~1.5) is associated with higher injury/overreaching risk in endurance and team sports. When ACWR is high, favor holding or reducing load rather than adding.',
   'established', array['load','acwr','injury','endurance']),
  ('sleep-recovery',
   'Sufficient sleep underpins recovery',
   'Chronic short sleep (under ~7 hours) impairs recovery, next-day performance, and hormonal/autonomic balance. Prioritize sleep before adding hard sessions; a poor night is a reason to soften intensity.',
   'established', array['sleep','recovery']),
  ('progressive-overload',
   'Adaptation needs gradual overload',
   'Fitness improves when training stress increases gradually with adequate recovery. Sudden large increases outpace adaptation; aim for modest week-to-week progression.',
   'established', array['load','progression','strength','endurance']),
  ('recovery-modulates-intensity',
   'Let recovery gate intensity',
   'On days recovery/readiness markers (HRV, resting HR, subjective feel) are clearly below baseline, reducing planned intensity or volume tends to preserve adaptation better than pushing through.',
   'reasonable', array['recovery','hrv','readiness','autoregulation']),
  ('rpe-autoregulation',
   'RPE-based autoregulation',
   'Adjusting a session using rating of perceived exertion (RPE) lets training track daily readiness. If warm-up/early efforts feel far harder than the target RPE, scaling back is reasonable.',
   'reasonable', array['rpe','autoregulation','load']),
  ('polarized-endurance',
   'Polarized endurance distribution',
   'Many endurance athletes respond well to mostly easy volume with a smaller share of hard work (roughly 80/20). Piling up moderate-hard sessions without easy days can blunt recovery.',
   'reasonable', array['endurance','intensity','polarized']),
  ('deload-weeks',
   'Periodic deloads',
   'Scheduling a reduced-load week periodically (e.g. every 3–5 weeks or when fatigue accumulates) can consolidate adaptation and reduce overreaching. Timing is individual.',
   'reasonable', array['deload','recovery','periodization']),
  ('hrv-trend-guidance',
   'HRV trends over single readings',
   'Trends in HRV relative to your rolling baseline are more informative than any single morning value; a multi-day suppression is a stronger signal to ease off than one low day.',
   'reasonable', array['hrv','recovery','trend']),
  ('cold-exposure-recovery',
   'Cold exposure for recovery',
   'Post-exercise cold water immersion may reduce soreness but could blunt some strength/hypertrophy adaptations if used routinely right after resistance training. Evidence is mixed and context-dependent.',
   'speculative', array['recovery','cold','strength']),
  ('fasted-training',
   'Fasted training for fat loss',
   'Training fasted is sometimes proposed to enhance fat oxidation or loss, but effects on body composition are inconsistent and may impair high-intensity performance. Treat as experimental.',
   'speculative', array['nutrition','fat-loss','endurance'])
on conflict do nothing;
