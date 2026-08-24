-- AI Coach — proactive-prompt backlog.
--
-- Prompts now collect in a Notifications inbox instead of chaining one-by-one
-- as popups. A prompt that has sat unanswered past the capture window ages out
-- to 'expired' (via expireStalePrompts) so the inbox can't grow without bound.
-- The (user_id, status, created_at desc) index created in 0005 already serves
-- the inbox read; no new index is needed here.

alter table public.coach_prompt
  drop constraint if exists coach_prompt_status_check,
  add constraint coach_prompt_status_check
    check (status in ('pending', 'answered', 'dismissed', 'skipped', 'expired'));
