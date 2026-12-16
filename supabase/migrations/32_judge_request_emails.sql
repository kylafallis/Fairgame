-- 32: judge request emails
--
-- judge-request-notify (emails the judge when a teacher sends a match
-- request) reads notified_at, which judge_requests never had, so the
-- function could not run. reminder_sent_at lets the weekly schedule nudge
-- a judge once when a request has waited 5 days. teacher_notified_at
-- records the "your request went out" copy to the teacher.
--
-- Numbered 32: 27 to 31 are taken (27b form limits, 28 is kept for parent
-- permission, 29 county finder, 30 online judging, 31 storage lockdown).

alter table public.judge_requests add column if not exists notified_at         timestamptz;
alter table public.judge_requests add column if not exists teacher_notified_at timestamptz;
alter table public.judge_requests add column if not exists reminder_sent_at    timestamptz;

-- The notify function counts recent sends per judge and per teacher
-- address to cap abuse of the public request form.
create index if not exists judge_requests_notified_idx
  on public.judge_requests (notified_at) where notified_at is not null;
