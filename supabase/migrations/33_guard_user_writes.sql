-- 33_guard_user_writes.sql
-- Security round 3: close the last places where a signed-in or anonymous
-- visitor could write values only the FairGame team should set.
--
-- NOT YET APPLIED. Review, then apply with the Supabase SQL editor or
-- `supabase db push`. Every statement is safe to run twice.
--
-- 1. judges: a judge could mark their own background check as cleared,
--    at sign-up or later from the judge portal (the authenticated role can
--    update every column of its own row, and fg_judges_guard did not cover
--    these). The admin list then showed "BG ✓". Now the guard also keeps:
--      background_check_status, background_check_date, confirmation_sent_at,
--      last_emailed_at, created_at (reset on sign-up, frozen afterwards)
--      signup_source, referred_by, code (set once at sign-up, frozen afterwards)
--
-- 2. judge_requests: anyone could insert a request already marked
--    "accepted" (it then showed in that teacher's portal as a confirmed judge),
--    pre-fill the notified_at / reminder_sent_at stamps so no email went out,
--    or put any name and address in judge_name / judge_email. A judge
--    answering a request could also rewrite every column of it, including
--    teacher_email. New trigger fg_judge_requests_guard:
--      insert (not admin): status 'pending', email stamps cleared,
--        judge_name and judge_email copied from the judges row, judge must be
--        active
--      update (not admin): only status (pending, accepted, declined) and
--        responded_at can change
--
-- 3. messages: any signed-in user could send to a whole role (to_role =
--    'teacher' reaches every teacher) with any from_role, e.g. 'admin', and a
--    recipient could rewrite a message they received. New trigger
--    fg_messages_guard:
--      insert (not admin): from_user_id and from_role come from the login;
--        messages go to the FairGame team only (to_role 'admin', no
--        to_user_id), which is the only kind the portals send today
--      update (not admin): only read and read_at can change
--
-- 4. Role claims: fg_claim_admin_role, fg_claim_judge_role and
--    fg_claim_mentor_role now also require a confirmed email. Supabase
--    already refuses sign-in before confirmation, so this is a second lock
--    in case that setting is ever switched off.
--    fg_accept_invite is left alone here because the parent-consent work
--    (migration 28) is changing it; add the same check there.
--
-- 5. fg_isef_categories gets a fixed search_path (database advisor warning).
--
-- 6. Form limits (migration 27b) could be skipped: they count recent rows
--    by created_at / ts, and the browser sets that value. A row sent with a
--    date in the past never counted, so a script could flood the public
--    forms. fg_form_throttle now stamps the time itself before counting.
--
-- Service-role callers (edge functions, cron) and admins are not affected:
-- each guard returns early for them, like fg_judges_guard already does.
--
-- Revert:
--   drop trigger if exists judge_requests_guard on public.judge_requests;
--   drop trigger if exists messages_guard on public.messages;
--   drop function if exists public.fg_judge_requests_guard();
--   drop function if exists public.fg_messages_guard();
--   and re-run the fg_judges_guard / fg_claim_* bodies from migration 25/26.

begin;

-- ── 1. judges ─────────────────────────────────────────────────────────────
create or replace function public.fg_judges_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user not in ('anon', 'authenticated') or public.fg_is_admin() then
    if tg_op = 'UPDATE' and new.status is distinct from old.status then
      new.admin_deactivated := (new.status = 'inactive');
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.status                  := 'unverified';
    new.admin_deactivated       := false;
    new.admin_notes             := null;
    new.profile_status          := 'new';
    new.profile_reviewed_at     := null;
    new.profile_reviewed_by     := null;
    new.profile_published_at    := null;
    new.times_served            := 0;
    new.background_check_status := null;
    new.background_check_date   := null;
    new.confirmation_sent_at    := null;
    new.last_emailed_at         := null;
    new.created_at              := now();
    return new;
  end if;

  -- A judge editing their own row.
  new.email                   := old.email;   -- the row is tied to their login by email
  new.unsubscribe_token       := old.unsubscribe_token;
  new.admin_notes             := old.admin_notes;
  new.admin_deactivated       := old.admin_deactivated;
  new.profile_status          := old.profile_status;
  new.profile_reviewed_at     := old.profile_reviewed_at;
  new.profile_reviewed_by     := old.profile_reviewed_by;
  new.profile_published_at    := old.profile_published_at;
  new.times_served            := old.times_served;
  new.background_check_status := old.background_check_status;
  new.background_check_date   := old.background_check_date;
  new.confirmation_sent_at    := old.confirmation_sent_at;
  new.last_emailed_at         := old.last_emailed_at;
  new.created_at              := old.created_at;
  new.signup_source           := old.signup_source;
  new.referred_by             := old.referred_by;
  new.code                    := coalesce(old.code, new.code);  -- first save may fill it in

  -- Hide / show their own listing, once approved and not switched off.
  if new.status is distinct from old.status
     and not (old.status in ('active', 'inactive')
              and new.status in ('active', 'inactive')
              and not old.admin_deactivated) then
    new.status := old.status;
  end if;

  return new;
end;
$$;

-- ── 2. judge_requests ─────────────────────────────────────────────────────
-- Security definer so it can look the judge up for an anonymous visitor,
-- who cannot read judges. Because of that, it tells callers apart by their
-- API role (auth.role(), as fg_form_throttle does), not current_user.
create or replace function public.fg_judge_requests_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name  text;
  v_email text;
begin
  if coalesce(auth.role(), '') not in ('anon', 'authenticated') or public.fg_is_admin() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.judge_id is null then
      raise exception 'Pick a judge first.';
    end if;
    select j.name, j.email into v_name, v_email
    from public.judges j
    where j.id = new.judge_id and j.status = 'active';
    if v_email is null then
      raise exception 'That judge is not taking requests right now.';
    end if;
    new.judge_name          := v_name;
    new.judge_email         := v_email;
    new.status              := 'pending';
    new.responded_at        := null;
    new.notified_at         := null;
    new.teacher_notified_at := null;
    new.reminder_sent_at    := null;
    new.created_at          := now();
    return new;
  end if;

  -- The judge answering. Everything but the answer stays as it was.
  if new.status not in ('pending', 'accepted', 'declined') then
    new.status := old.status;
  end if;
  new.id                  := old.id;
  new.fair_id             := old.fair_id;
  new.judge_id            := old.judge_id;
  new.judge_email         := old.judge_email;
  new.judge_name          := old.judge_name;
  new.teacher_name        := old.teacher_name;
  new.teacher_email       := old.teacher_email;
  new.school              := old.school;
  new.fair_date           := old.fair_date;
  new.message             := old.message;
  new.created_at          := old.created_at;
  new.notified_at         := old.notified_at;
  new.teacher_notified_at := old.teacher_notified_at;
  new.reminder_sent_at    := old.reminder_sent_at;
  return new;
end;
$$;

drop trigger if exists judge_requests_guard on public.judge_requests;
create trigger judge_requests_guard
  before insert or update on public.judge_requests
  for each row execute function public.fg_judge_requests_guard();

-- ── 3. messages ───────────────────────────────────────────────────────────
create or replace function public.fg_messages_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user not in ('anon', 'authenticated') or public.fg_is_admin() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.to_user_id is not null or coalesce(new.to_role, 'admin') <> 'admin' then
      raise exception 'Messages from the portal go to the FairGame team.';
    end if;
    new.from_user_id := auth.uid();
    new.from_role    := public.fg_role();
    new.to_role      := 'admin';
    new.read         := false;
    new.read_at      := null;
    new.created_at   := now();
    return new;
  end if;

  -- A recipient marking a message read. Nothing else changes.
  new.id           := old.id;
  new.from_user_id := old.from_user_id;
  new.from_role    := old.from_role;
  new.to_user_id   := old.to_user_id;
  new.to_role      := old.to_role;
  new.subject      := old.subject;
  new.body         := old.body;
  new.created_at   := old.created_at;
  return new;
end;
$$;

drop trigger if exists messages_guard on public.messages;
create trigger messages_guard
  before insert or update on public.messages
  for each row execute function public.fg_messages_guard();

-- ── 4. role claims need a confirmed email ─────────────────────────────────
create or replace function public.fg_claim_admin_role()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_name  text;
begin
  select email into v_email from auth.users
  where id = auth.uid() and email_confirmed_at is not null;
  if v_email is null then
    return null;
  end if;

  -- The gate. An already-claimed grant is spent and does nothing, so
  -- removing an admin from user_roles later is not undone at next login.
  select full_name into v_name
  from public.admin_grants
  where lower(email) = lower(v_email)
    and claimed_at is null;

  if not found then
    return null;
  end if;

  v_name := coalesce(v_name,
                     auth.jwt() -> 'user_metadata' ->> 'name',
                     split_part(v_email, '@', 1));

  insert into public.user_roles (user_id, role, full_name)
  values (auth.uid(), 'admin', v_name)
  on conflict (user_id) do update
    set role      = 'admin',
        full_name = coalesce(user_roles.full_name, excluded.full_name);

  update public.admin_grants
     set claimed_at = now(),
         claimed_by = auth.uid()
   where lower(email) = lower(v_email)
     and claimed_at is null;

  return 'admin';
end;
$$;

create or replace function public.fg_claim_judge_role()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_role  text;
  v_name  text;
begin
  select email into v_email from auth.users
  where id = auth.uid() and email_confirmed_at is not null;
  if v_email is null then
    raise exception 'Not signed in';
  end if;

  -- The gate. Anything other than an activated application declines.
  if not exists (
    select 1 from public.judges
    where lower(email) = lower(v_email)
      and status = 'active'
  ) then
    return null;
  end if;

  v_name := coalesce(
    (select name from public.judges
      where lower(email) = lower(v_email)
      order by created_at desc limit 1),
    auth.jwt() -> 'user_metadata' ->> 'name');

  -- Does nothing on conflict, so this can never overwrite a role that is
  -- already on file. An admin who also judges stays an admin.
  insert into public.user_roles (user_id, role, full_name)
  values (auth.uid(), 'judge', v_name)
  on conflict (user_id) do nothing;

  select role into v_role from public.user_roles where user_id = auth.uid();
  return v_role;
end;
$$;

create or replace function public.fg_claim_mentor_role()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_role  text;
  v_name  text;
begin
  select email into v_email from auth.users
  where id = auth.uid() and email_confirmed_at is not null;
  if v_email is null then
    raise exception 'Not signed in';
  end if;

  -- The gate.
  if not exists (
    select 1 from public.portal_requests
    where type = 'mentor' and status = 'active'
      and lower(email) = lower(v_email)
  ) then
    return null;
  end if;

  v_name := coalesce(
    (select name from public.portal_requests
      where type = 'mentor' and lower(email) = lower(v_email)
      order by created_at desc limit 1),
    auth.jwt() -> 'user_metadata' ->> 'name');

  -- Does nothing on conflict, so this can never overwrite a role that
  -- is already on file. An admin who also mentors stays an admin.
  insert into public.user_roles (user_id, role, full_name)
  values (auth.uid(), 'mentor', v_name)
  on conflict (user_id) do nothing;

  select role into v_role from public.user_roles where user_id = auth.uid();

  -- A brand new account may complete a match that was waiting on it.
  update public.mentorships
  set mentor_user_id = auth.uid()
  where mentor_user_id is null and lower(mentor_email) = lower(v_email);

  return v_role;
end;
$$;

-- ── 5. advisor fix ────────────────────────────────────────────────────────
alter function public.fg_isef_categories() set search_path = public;

-- ── 6. form limits stamp their own time ──────────────────────────────────
create or replace function public.fg_form_throttle()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_time_col  text     := tg_argv[0];
  v_win       interval := tg_argv[1]::interval;
  v_max       int      := tg_argv[2]::int;
  v_email_col text     := tg_argv[3];
  v_ewin      interval := tg_argv[4]::interval;
  v_emax      int      := tg_argv[5]::int;
  v_email     text;
  v_n         int;
begin
  if coalesce(auth.role(), '') = 'service_role' or public.fg_is_admin() then
    return new;
  end if;

  -- The time a row was sent is the server's, never the browser's, so a
  -- back-dated row still counts toward the limit.
  new := jsonb_populate_record(new, jsonb_build_object(v_time_col, now()));

  execute format('select count(*) from %I.%I where %I > now() - $1',
                 tg_table_schema, tg_table_name, v_time_col)
    into v_n using v_win;
  if v_n >= v_max then
    raise exception 'Too many submissions. Please try again later.'
      using errcode = 'P0001', hint = 'fg_form_throttle: site-wide';
  end if;

  if v_email_col <> '' then
    v_email := lower(trim(to_jsonb(new) ->> v_email_col));
    if v_email is not null and v_email <> '' then
      execute format('select count(*) from %I.%I where lower(trim(%I)) = $1 and %I > now() - $2',
                     tg_table_schema, tg_table_name, v_email_col, v_time_col)
        into v_n using v_email, v_ewin;
      if v_n >= v_emax then
        raise exception 'Too many submissions. Please try again later.'
          using errcode = 'P0001', hint = 'fg_form_throttle: per-email';
      end if;
    end if;
  end if;

  return new;
end;
$$;

commit;
