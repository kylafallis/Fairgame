-- 25: least privilege for the public site key (Dec 12 2026 security review).
--
-- Row level security already decides what each person sees. This adds a
-- second lock: the anonymous role (anyone holding the public site key,
-- which is in every page) can only touch the handful of tables and
-- functions the public pages actually use.
--
-- If you add a public page that needs a table or function as a visitor
-- who is not signed in, grant it to anon explicitly in a migration.

-- ── Functions ────────────────────────────────────────────────────────
-- Security-definer functions run with the owner's rights, so nobody who
-- has not signed in should be able to call them unless a public page needs it.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig, pg_get_function_result(p.oid) as res
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.prosecdef
      and p.prokind = 'f'
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    -- Trigger and event-trigger functions are never called directly.
    if f.res in ('trigger', 'event_trigger') then
      execute format('revoke execute on function %s from authenticated', f.sig);
    end if;
  end loop;
end $$;

-- What visitors who are not signed in genuinely need:
grant execute on function public.fg_consent_lookup(uuid)                    to anon;  -- consent.html
grant execute on function public.fg_consent_sign(uuid, text, text, text)    to anon;  -- consent.html
grant execute on function public.fg_consent_revoke(uuid, text)              to anon;  -- consent.html
grant execute on function public.fg_club_consent_lookup(uuid)               to anon;  -- club consent links
grant execute on function public.fg_invite_preview(text)                    to anon;  -- accept-invite.html
grant execute on function public.fg_fair_page(text)                         to anon;  -- fair.html
grant execute on function public.fg_state_fairs_public(character)           to anon;  -- fair.html
grant execute on function public.fg_outreach_unsubscribe(uuid)              to anon;  -- unsubscribe.html
grant execute on function public.fg_judge_email_exists(text)                to anon;  -- judge sign-up form
grant execute on function public.fg_judge_link_info(text)                   to anon;  -- judge sign-up links
-- Used by row-level policies and the judges/portal_requests guard
-- triggers, which run as the visitor.
grant execute on function public.fg_is_admin()                              to anon;

-- Signed-in people still call the rest from their portals; each checks the
-- caller's role inside. These three have no role check and no page uses
-- them, so they are admin/SQL-editor only.
revoke execute on function public.fg_match_judge_fairs(uuid)  from authenticated;
revoke execute on function public.fg_judge_profile_gaps(uuid) from authenticated;
revoke execute on function public.fg_scan_terms(text)         from authenticated;
-- Helpers only ever called from inside other security-definer functions.
revoke execute on function public.fg_fair_public_row(public.fair_events)  from authenticated;
revoke execute on function public.fg_school_json(public.region_schools)   from authenticated;

-- ── Tables and views ────────────────────────────────────────────────
revoke all on all tables in schema public from anon;

-- Public pages read these:
grant select on public.fair_deadlines, public.fair_events, public.fair_grade_rules,
                public.stats, public.zip_counties, public.judges_public,
                public.v_state_fair_counts, public.v_upcoming_fair_deadlines
  to anon;

-- Public forms write these (insert only; RLS and guard triggers apply):
grant insert on public.curriculum_feedback, public.email_subscribers, public.events,
                public.judge_requests, public.judges, public.portal_requests,
                public.resource_downloads
  to anon;

-- New tables and functions no longer reach anon by default.
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke execute on functions from anon, public;
