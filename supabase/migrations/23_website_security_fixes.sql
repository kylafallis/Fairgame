-- FairGame website fixes, prepared Dec 3 2026. NOT RUN YET.
-- Paste into the Supabase SQL editor (project FairGame Database) and press Run,
-- only after Kyla says yes. Runs as one transaction: if any line fails, nothing changes.
-- Separate from tonight-database-change.sql (judge locations + state contacts).

begin;

-- ---------------------------------------------------------------------
-- 1. Stop the public from reading private admin views
-- ---------------------------------------------------------------------
-- These views ran with the owner's rights, so anyone holding the site's
-- public key (it is in every page) could read them. v_judge_review_queue
-- gave out all 56 judges' names and emails; fg_conversation_index and
-- fg_mentorship_readiness gave out student names, schools and guardian
-- emails. From now on each view obeys the reader's own access, so admins
-- still see everything and visitors see nothing.

alter view public.v_judge_review_queue      set (security_invoker = true);
alter view public.v_judge_coverage_by_state set (security_invoker = true);
alter view public.fg_conversation_index     set (security_invoker = true);
alter view public.fg_mentorship_readiness   set (security_invoker = true);
alter view public.fg_message_review_queue   set (security_invoker = true);
alter view public.v_state_fair_counts       set (security_invoker = true);
alter view public.v_upcoming_fair_deadlines set (security_invoker = true);

revoke all on public.v_judge_review_queue, public.v_judge_coverage_by_state,
              public.fg_conversation_index, public.fg_mentorship_readiness,
              public.fg_message_review_queue
  from anon;


-- ---------------------------------------------------------------------
-- 2. Bring the public judge map back
-- ---------------------------------------------------------------------
-- judgemap.html asks judges_public for "region" and "geocode_source",
-- which the live view no longer has, so the map's request fails and it
-- shows no judges. Rebuilt with exactly what the map reads. The referral
-- code and the staff-only email column are left out on purpose.
-- (Stays owner-rights: that is how visitors see the public columns only.)

drop view if exists public.judges_public;
create view public.judges_public as
select id, name, org, city, county, state_code, country, region,
       expertise, available_level, travel_miles, travel_range, virtual_ok,
       round(latitude, 2)  as latitude,
       round(longitude, 2) as longitude,
       geocode_source, created_at
from public.judges
where status = 'active';

grant select on public.judges_public to anon, authenticated;
comment on view public.judges_public is
  'Active judges, public columns only, for the public judge map and impact report.';


-- ---------------------------------------------------------------------
-- 3. Let admins approve or reject portal requests again
-- ---------------------------------------------------------------------
-- Approve/Reject in the admin portal fails with "permission denied for
-- table portal_requests" (seen today 2:37 PM ET): signed-in users were
-- never granted UPDATE. 17 requests are stuck at pending.
-- The admin rules on four tables also trusted an old login flag instead
-- of the user_roles table, so 2 removed admins (role now "inactive")
-- still pass them and 1 current admin does not. They now use fg_is_admin().

grant update on table public.portal_requests to authenticated;

drop policy if exists "admin manages all portal requests" on public.portal_requests;
create policy "admin manages all portal requests" on public.portal_requests
  for all to authenticated using (public.fg_is_admin()) with check (public.fg_is_admin());

drop policy if exists "admin manages all mentorships" on public.mentorships;
-- (mentorships_admin_write already gives admins full access via fg_is_admin())

drop policy if exists "admin manages all mentorship sessions" on public.mentorship_sessions;
create policy "admin manages all mentorship sessions" on public.mentorship_sessions
  for all to authenticated using (public.fg_is_admin()) with check (public.fg_is_admin());

drop policy if exists "admin can read events" on public.events;
create policy "admin can read events" on public.events
  for select to authenticated using (public.fg_is_admin());


-- ---------------------------------------------------------------------
-- 4. Signed-in accounts could read and edit other people's data
-- ---------------------------------------------------------------------
-- Anyone can create an account on the login page. These rules let ANY
-- signed-in account (a judge, a student) read every newsletter email,
-- every teacher's fair registration and every judge request, and change
-- the homepage numbers. Now: admins see all; people see their own.

-- Newsletter / donor sign-ups: anyone may add, only admins read.
drop policy if exists allow_auth_read_email on public.email_subscribers;
drop policy if exists auth_all_email        on public.email_subscribers;
drop policy if exists anon_insert_email     on public.email_subscribers;  -- duplicate of allow_public_insert_email
create policy email_subscribers_auth_insert on public.email_subscribers
  for insert to authenticated with check (true);
create policy email_subscribers_admin on public.email_subscribers
  for all to authenticated using (public.fg_is_admin()) with check (public.fg_is_admin());

-- Download counts: anyone may log one, only admins read the list.
drop policy if exists allow_auth_read_downloads on public.resource_downloads;
drop policy if exists auth_all_downloads        on public.resource_downloads;
drop policy if exists anon_insert_downloads     on public.resource_downloads;  -- duplicate
create policy resource_downloads_auth_insert on public.resource_downloads
  for insert to authenticated with check (true);
create policy resource_downloads_admin on public.resource_downloads
  for all to authenticated using (public.fg_is_admin()) with check (public.fg_is_admin());

-- Homepage numbers: everyone reads, only admins change.
drop policy if exists allow_auth_update_stats on public.stats;
drop policy if exists auth_all_stats          on public.stats;
drop policy if exists anon_read_stats         on public.stats;  -- duplicate of allow_public_read_stats
create policy stats_auth_read on public.stats for select to authenticated using (true);
create policy stats_admin on public.stats
  for all to authenticated using (public.fg_is_admin()) with check (public.fg_is_admin());

-- Teacher fair registrations: a teacher sees and edits their own.
-- The anonymous insert rule is removed: no page uses it, and through the
-- directory trigger it let anyone post a "verified" public fair listing.
drop policy if exists auth_all_fairs    on public.fairs;
drop policy if exists anon_insert_fairs on public.fairs;
create policy fairs_own on public.fairs
  for all to authenticated
  using (teacher_user_id = auth.uid() or public.fg_is_admin())
  with check (teacher_user_id = auth.uid() or public.fg_is_admin());

-- Judge requests: the public map and teachers may send one; the judge it
-- is for and the teacher who sent it can see it; the judge can answer it.
drop policy if exists auth_all_requests on public.judge_requests;
create policy judge_requests_auth_insert on public.judge_requests
  for insert to authenticated with check (true);
create policy judge_requests_read on public.judge_requests
  for select to authenticated using (
    public.fg_is_admin()
    or lower(teacher_email) = lower(auth.jwt() ->> 'email')
    or judge_id in (select j.id from public.judges j
                    where lower(trim(j.email)) = lower(auth.jwt() ->> 'email')));
create policy judge_requests_judge_answer on public.judge_requests
  for update to authenticated
  using (public.fg_is_admin()
         or judge_id in (select j.id from public.judges j
                         where lower(trim(j.email)) = lower(auth.jwt() ->> 'email')))
  with check (public.fg_is_admin()
         or judge_id in (select j.id from public.judges j
                         where lower(trim(j.email)) = lower(auth.jwt() ->> 'email')));
create policy judge_requests_admin_delete on public.judge_requests
  for delete to authenticated using (public.fg_is_admin());


-- ---------------------------------------------------------------------
-- 5. Approved teachers and mentors told "still under review"
-- ---------------------------------------------------------------------
-- login.js and every portal call fg_my_request_status, which was never
-- created (404 in today's logs). The fallback misses anyone whose sign-up
-- email had capitals. This is the function from migration 16, part 1.

create or replace function public.fg_my_request_status(p_type text)
returns text language sql stable security definer set search_path = public
as $$
  select pr.status
  from public.portal_requests pr
  join auth.users u on lower(trim(u.email)) = lower(trim(pr.email))
  where u.id = auth.uid() and pr.type = p_type
  order by case pr.status when 'active' then 0 when 'rejected' then 1 else 2 end,
           pr.created_at desc
  limit 1;
$$;
revoke all on function public.fg_my_request_status(text) from public, anon;
grant execute on function public.fg_my_request_status(text) to authenticated;


-- ---------------------------------------------------------------------
-- 6. Homepage curriculum feedback form
-- ---------------------------------------------------------------------
-- The "Send feedback" box on the homepage saves to curriculum_feedback,
-- which does not exist, so every submission shows "Something went wrong".

create table if not exists public.curriculum_feedback (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(name) <= 200),
  email      text not null check (length(email) <= 320),
  message    text not null check (length(message) <= 5000),
  source     text check (length(source) <= 60),
  created_at timestamptz not null default now()
);
alter table public.curriculum_feedback enable row level security;
grant insert on public.curriculum_feedback to anon, authenticated;
grant select, delete on public.curriculum_feedback to authenticated;
create policy curriculum_feedback_submit on public.curriculum_feedback
  for insert to anon, authenticated with check (true);
create policy curriculum_feedback_admin on public.curriculum_feedback
  for select to authenticated using (public.fg_is_admin());
create policy curriculum_feedback_admin_delete on public.curriculum_feedback
  for delete to authenticated using (public.fg_is_admin());


-- ---------------------------------------------------------------------
-- 7. Housekeeping the security advisor flags
-- ---------------------------------------------------------------------
-- Background jobs the browser never calls, but anyone could trigger
-- (they rewrite judge/fair map positions or create fair listings).
revoke execute on function public.fg_geocode_fairs()           from public, anon, authenticated;
revoke execute on function public.fg_geocode_judges_from_zip() from public, anon, authenticated;
revoke execute on function public.fg_seed_plan_tasks(uuid)     from public, anon, authenticated;
revoke execute on function public.fg_sync_plan_fair(uuid)      from public, anon, authenticated;
revoke execute on function public.fg_sync_school_fair(uuid)    from public, anon, authenticated;
revoke execute on function public.fg_judge_profile_gaps(uuid)  from public, anon;

-- Pin search_path on helper functions (advisor: "role mutable search_path").
alter function public.fg_clean_county(text)                              set search_path = public;
alter function public.fg_consent_is_valid(public.guardian_consents)      set search_path = public;
alter function public.fg_county_key(text)                                set search_path = public;
alter function public.fg_mask_email(text)                                set search_path = public;
alter function public.fg_mentor_messages_immutable()                     set search_path = public;
alter function public.fg_miles_between(numeric,numeric,numeric,numeric)  set search_path = public;
alter function public.fg_pick(jsonb,text[])                              set search_path = public;
alter function public.fg_scan_contact_info(text)                         set search_path = public;
alter function public.fg_scan_safeguarding(text)                         set search_path = public;
alter function public.fg_slugify(text)                                   set search_path = public;
alter function public.fg_text_array(jsonb)                               set search_path = public;
alter function public.fg_touch_updated_at()                              set search_path = public;

commit;
