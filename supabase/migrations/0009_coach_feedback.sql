-- AI Coach v3 — message feedback (thumbs up/down).
--
-- Stores the athlete's rating on an assistant turn so the coach can adapt: the
-- context assembler feeds recent up/down signals (and the last down-voted answer)
-- back into future turns as a style/quality hint.

alter table public.coach_chat_message
  add column if not exists feedback smallint
    check (feedback is null or feedback in (-1, 1));
