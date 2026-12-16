-- ---------------------------------------------------------------------
-- MIGRATION 21 - REGIONAL FAIR DIRECTORS ADD SCHOOLS AND STUDENT CLUBS,
--                GRADE RULES (NEOSEF), AND THE ONBOARDING QUIZ
-- ---------------------------------------------------------------------
-- Run after 20. Safe to run more than once.
--
-- PART 1  Invitations can now also be for a school (the teacher who runs
--         its fair) or a student club leader. Both are created from a
--         school pinned on the map, never typed in freehand.
-- PART 2  Grade rules. Some regional fairs only take certain grades.
--         NEOSEF (Northeast Ohio Science and Engineering Fair) takes
--         grades 7-12 from seven counties; every school pinned in those
--         counties is told so in its invitation, on the accept page, and
--         in its portal. More rules are rows, not code.
-- PART 3  Schools and student clubs. A regional fair director (stored
--         as regional_coordinator, shown as "regional fair director")
--         pins schools in their own region; a state director anywhere in
--         their state; an admin anywhere.
-- PART 4  The school / club invitation itself.
-- PART 5  Accepting. A school contact confirms they are an adult staff
--         member. A student club leader gives a date of birth (checked
--         here, never stored), must be 13 or older, agrees to the terms,
--         privacy policy and club leader code of conduct, and - if under
--         18 - a parent or guardian has to give permission before the
--         account opens.
-- PART 6  Onboarding answers and plan progress for teachers, students
--         and club leaders.
--
-- The database role name regional_coordinator is unchanged so nothing
-- that already uses it breaks; only the label people see changes.
--
-- Needs migration 18 (and 07 for guardian_consents). It does NOT need
-- 20: the one helper it shares with 20, fg_county_key, is defined below
-- with exactly the same body, so the two can run in either order.


-- ---------------------------------------------------------------------
-- PART 0 - WHAT THIS NEEDS
-- ---------------------------------------------------------------------

do $$
begin
  if to_regprocedure('public.fg_my_scope()') is null
     or to_regprocedure('public.fg_clean_county(text)') is null
     or to_regclass('public.role_invites') is null then
    raise exception 'Run migration 18 (18_state_directors.sql) first, then this one.';
  end if;
  if to_regclass('public.guardian_consents') is null then
    raise exception 'Run migration 07 (07_mentor_schema.sql) first, then this one.';
  end if;
end $$;

-- County names compared ignoring case, accents, punctuation and a
-- "County"/"Parish" suffix. Identical to migration 20's definition.
create or replace function public.fg_county_key(p text)
returns text
language sql
immutable
as $$
  select nullif(lower(regexp_replace(
           translate(coalesce(public.fg_clean_county(p), ''),
                     'ñÑáàâäéèêëíìîïóòôöúùûüçÁÀÂÄÉÈÊËÍÌÎÏÓÒÔÖÚÙÛÜÇ',
                     'nNaaaaeeeeiiiioooouuuucAAAAEEEEIIIIOOOOUUUUC'),
           '[^A-Za-z0-9]', '', 'g')), '');
$$;


-- ---------------------------------------------------------------------
-- PART 1 - TWO MORE KINDS OF INVITATION
-- ---------------------------------------------------------------------

alter table public.role_invites drop constraint if exists role_invites_role_check;
alter table public.role_invites add constraint role_invites_role_check
  check (role in ('state_director','regional_coordinator','teacher','ambassador'));

alter table public.role_invites add column if not exists school_id uuid;
alter table public.role_invites add column if not exists notices jsonb not null default '[]';
alter table public.role_invites add column if not exists guardian_consent_id uuid;
alter table public.role_invites add column if not exists awaiting_guardian_at timestamptz;

grant select (school_id, notices, awaiting_guardian_at) on public.role_invites to authenticated;


-- ---------------------------------------------------------------------
-- PART 2 - GRADE RULES
-- ---------------------------------------------------------------------

create table if not exists public.fair_grade_rules (
  id          uuid primary key default gen_random_uuid(),
  state_code  char(2) not null check (state_code ~ '^[A-Z]{2}$'),
  short_name  text not null,
  fair_name   text not null,
  counties    text[] not null default '{}',
  grade_min   smallint,
  grade_max   smallint,
  message     text not null,
  url         text,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  unique (state_code, short_name)
);

alter table public.fair_grade_rules enable row level security;

-- Public information: anyone, signed in or not, may read the active rules.
drop policy if exists "fair_grade_rules_read" on public.fair_grade_rules;
create policy "fair_grade_rules_read" on public.fair_grade_rules
  for select to anon, authenticated using (active or public.fg_is_admin());

drop policy if exists "fair_grade_rules_admin" on public.fair_grade_rules;
create policy "fair_grade_rules_admin" on public.fair_grade_rules
  for all to authenticated using (public.fg_is_admin()) with check (public.fg_is_admin());

grant select on public.fair_grade_rules to anon, authenticated;

-- NEOSEF: grades 7-12 at public, private, parochial and home schools in
-- these seven counties (neosef.org; confirm each season).
insert into public.fair_grade_rules (state_code, short_name, fair_name, counties, grade_min, grade_max, message, url)
values ('OH', 'NEOSEF', 'Northeast Ohio Science and Engineering Fair',
        array['Cuyahoga','Geauga','Lake','Lorain','Medina','Portage','Summit'], 7, 12,
        'Your school is in the NEOSEF region (Northeast Ohio Science and Engineering Fair). NEOSEF only accepts students in 7th grade and above. Students in 6th grade and below can still take part in your school fair, but cannot advance to NEOSEF.',
        'https://www.neosef.org')
on conflict (state_code, short_name) do update
  set fair_name = excluded.fair_name, counties = excluded.counties,
      grade_min = excluded.grade_min, grade_max = excluded.grade_max,
      message = excluded.message, url = excluded.url, active = true;

-- The rules that apply to one county. Returns [] when none do.
create or replace function public.fg_grade_rules_for(p_state char(2), p_county text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'short_name', r.short_name, 'fair_name', r.fair_name,
           'grade_min', r.grade_min, 'grade_max', r.grade_max,
           'message', r.message, 'url', r.url) order by r.short_name), '[]'::jsonb)
  from public.fair_grade_rules r
  where r.active
    and r.state_code = upper(p_state)
    and public.fg_county_key(p_county) is not null
    and exists (select 1 from unnest(r.counties) c
                where public.fg_county_key(c) = public.fg_county_key(p_county));
$$;

grant execute on function public.fg_grade_rules_for(char, text) to anon, authenticated;


-- ---------------------------------------------------------------------
-- PART 3 - SCHOOLS AND STUDENT CLUBS
-- ---------------------------------------------------------------------

create table if not exists public.region_schools (
  id             uuid primary key default gen_random_uuid(),
  state_code     char(2) not null check (state_code ~ '^[A-Z]{2}$'),
  region_id      uuid references public.state_regions(id) on delete set null,
  kind           text not null default 'school' check (kind in ('school','student_club')),
  name           text not null check (length(trim(name)) between 1 and 160),
  address        text,
  city           text,
  county         text,
  postal_code    text,
  latitude       numeric(9,6) check (latitude  between -90  and 90),
  longitude      numeric(9,6) check (longitude between -180 and 180),
  grade_min      smallint check (grade_min between 0 and 12),
  grade_max      smallint check (grade_max between 0 and 12),
  fair_status    text not null default 'unknown' check (fair_status in
                   ('unknown','no_fair','interested','planning','scheduled','annual','paused')),
  contact_name   text,
  contact_email  text check (contact_email is null or contact_email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
  notes          text,
  invite_id      uuid references public.role_invites(id) on delete set null,
  invited_at     timestamptz,
  joined_user_id uuid references auth.users(id) on delete set null,
  joined_at      timestamptz,
  created_by     uuid references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index if not exists region_schools_state_idx  on public.region_schools (state_code);
create index if not exists region_schools_region_idx on public.region_schools (region_id);

drop trigger if exists region_schools_touch on public.region_schools;
create trigger region_schools_touch before update on public.region_schools
  for each row execute function public.fg_touch_updated_at();

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'role_invites_school_fk') then
    alter table public.role_invites add constraint role_invites_school_fk
      foreign key (school_id) references public.region_schools(id) on delete set null;
  end if;
end $$;

-- Everything goes through the functions below. Contact addresses (some
-- of them students') are never readable straight from the table.
alter table public.region_schools enable row level security;
drop policy if exists "region_schools_admin" on public.region_schools;
create policy "region_schools_admin" on public.region_schools
  for all to authenticated using (public.fg_is_admin()) with check (public.fg_is_admin());
revoke all on public.region_schools from anon;

comment on table public.region_schools is
  'Schools and student clubs pinned on the map by regional fair directors, state directors and admins. Each can be sent a one-time invitation.';

-- Which region a county belongs to in a state, or null.
create or replace function public.fg_region_for_county(p_state char(2), p_county text)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select r.id from public.state_regions r
  where r.state_code = upper(p_state)
    and public.fg_county_key(p_county) is not null
    and exists (select 1 from unnest(r.counties) c where public.fg_county_key(c) = public.fg_county_key(p_county))
  limit 1;
$$;

-- May the caller add or change schools in this state / region?
--   admin: anywhere. state director: their state. regional fair
--   director: their own region only.
create or replace function public.fg_can_manage_schools(p_state char(2), p_region uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select ur.role = 'admin'
        or (ur.role = 'state_director' and ur.state_code = upper(p_state))
        or (ur.role = 'regional_coordinator' and ur.state_code = upper(p_state)
            and ur.region_id is not null and ur.region_id = p_region)
    from public.user_roles ur
    where ur.user_id = auth.uid()
  ), false);
$$;

grant execute on function public.fg_can_manage_schools(char, uuid) to authenticated;

-- One school, as the page shows it: invitation state and grade rules
-- included.
create or replace function public.fg_school_json(s public.region_schools)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select to_jsonb(s) - 'created_by'
    || jsonb_build_object(
         'region_name', (select name from public.state_regions where id = s.region_id),
         'grade_rules', public.fg_grade_rules_for(s.state_code, s.county),
         'invite', (select jsonb_build_object(
              'id', i.id, 'email', i.email, 'created_at', i.created_at,
              'expires_at', i.expires_at, 'emailed_at', i.emailed_at,
              'accepted_at', i.accepted_at, 'notices', i.notices,
              'status', case when i.revoked_at is not null then 'revoked'
                             when i.accepted_at is not null then 'accepted'
                             when i.awaiting_guardian_at is not null then 'awaiting_guardian'
                             when i.expires_at < now() then 'expired'
                             else 'open' end)
            from public.role_invites i where i.id = s.invite_id));
$$;

create or replace function public.fg_save_school(p_id uuid, p_fields jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me     record;
  v_old    public.region_schools;
  v_state  char(2);
  v_region uuid;
  v_row    public.region_schools;
  v_email  text;
  v_kind   text;
  v_status text;
  f        jsonb := coalesce(p_fields, '{}'::jsonb);
begin
  select * into v_me from public.fg_my_scope();
  if v_me.role is null then raise exception 'Sign in first.'; end if;

  if p_id is not null then
    select * into v_old from public.region_schools where id = p_id;
    if not found then raise exception 'That school no longer exists. Reload the page.'; end if;
    v_state := v_old.state_code;
  else
    v_state := upper(coalesce(nullif(f->>'state_code', ''), v_me.state_code));
  end if;
  if v_me.role in ('state_director', 'regional_coordinator') then
    v_state := v_me.state_code;
  end if;
  if v_state is null or v_state !~ '^[A-Z]{2}$' then raise exception 'Pick a state.'; end if;

  -- Region: a regional fair director's schools are always in their own
  -- region. Others may choose one, or leave it to the county.
  if v_me.role = 'regional_coordinator' then
    v_region := v_me.region_id;
  elsif f ? 'region_id' and nullif(f->>'region_id', '') is not null then
    v_region := (f->>'region_id')::uuid;
  else
    v_region := coalesce(public.fg_region_for_county(v_state, f->>'county'), v_old.region_id);
  end if;
  if v_region is not null and not exists (select 1 from public.state_regions where id = v_region and state_code = v_state) then
    raise exception 'That region is not in %.', v_state;
  end if;

  if not public.fg_can_manage_schools(v_state, v_region)
     or (v_old.id is not null and not public.fg_can_manage_schools(v_old.state_code, v_old.region_id)) then
    raise exception 'You can only add schools in your own %.',
      case when v_me.role = 'regional_coordinator' then 'region' else 'state' end;
  end if;

  if length(trim(coalesce(f->>'name', ''))) = 0 then raise exception 'Give the school a name.'; end if;
  v_kind := coalesce(nullif(f->>'kind', ''), v_old.kind, 'school');
  if v_kind not in ('school', 'student_club') then raise exception 'Unknown kind %.', v_kind; end if;
  v_status := coalesce(nullif(f->>'fair_status', ''), v_old.fair_status, 'unknown');
  v_email := nullif(lower(trim(coalesce(f->>'contact_email', ''))), '');
  if v_email is not null and v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'That contact email does not look right.';
  end if;
  if nullif(f->>'latitude', '') is null or nullif(f->>'longitude', '') is null then
    raise exception 'Put a pin on the map, or look up the address, so we know where the school is.';
  end if;

  if p_id is null then
    insert into public.region_schools (state_code, region_id, kind, name, address, city, county, postal_code,
      latitude, longitude, grade_min, grade_max, fair_status, contact_name, contact_email, notes, created_by)
    values (v_state, v_region, v_kind, trim(f->>'name'),
      nullif(trim(coalesce(f->>'address', '')), ''), nullif(trim(coalesce(f->>'city', '')), ''),
      public.fg_clean_county(f->>'county'), nullif(trim(coalesce(f->>'postal_code', '')), ''),
      (f->>'latitude')::numeric, (f->>'longitude')::numeric,
      nullif(f->>'grade_min', '')::smallint, nullif(f->>'grade_max', '')::smallint,
      v_status, nullif(trim(coalesce(f->>'contact_name', '')), ''), v_email,
      nullif(trim(coalesce(f->>'notes', '')), ''), auth.uid())
    returning * into v_row;
  else
    update public.region_schools set
      region_id = v_region, kind = v_kind, name = trim(f->>'name'),
      address = nullif(trim(coalesce(f->>'address', '')), ''),
      city = nullif(trim(coalesce(f->>'city', '')), ''),
      county = public.fg_clean_county(f->>'county'),
      postal_code = nullif(trim(coalesce(f->>'postal_code', '')), ''),
      latitude = (f->>'latitude')::numeric, longitude = (f->>'longitude')::numeric,
      grade_min = nullif(f->>'grade_min', '')::smallint, grade_max = nullif(f->>'grade_max', '')::smallint,
      fair_status = v_status,
      contact_name = nullif(trim(coalesce(f->>'contact_name', '')), ''),
      contact_email = v_email,
      notes = nullif(trim(coalesce(f->>'notes', '')), '')
    where id = p_id
    returning * into v_row;
  end if;
  return public.fg_school_json(v_row);
end;
$$;

grant execute on function public.fg_save_school(uuid, jsonb) to authenticated;

create or replace function public.fg_delete_school(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_row public.region_schools;
begin
  select * into v_row from public.region_schools where id = p_id;
  if not found then return; end if;
  if not public.fg_can_manage_schools(v_row.state_code, v_row.region_id) then
    raise exception 'You can only remove schools you manage.';
  end if;
  update public.role_invites set revoked_at = now(), revoked_by = auth.uid()
   where school_id = p_id and accepted_at is null and revoked_at is null;
  delete from public.region_schools where id = p_id;
end;
$$;

grant execute on function public.fg_delete_school(uuid) to authenticated;

-- The schools a person may see: admin any state (and optionally one
-- region), director their state, regional fair director their region
-- (schools filed under it, plus unfiled ones in its counties).
create or replace function public.fg_region_schools(p_state char(2), p_region uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_me     record;
  v_state  char(2) := upper(p_state);
  v_keys   text[];
begin
  select * into v_me from public.fg_my_scope();
  if v_me.role = 'admin' then
    null;
  elsif v_me.role = 'state_director' then
    v_state := v_me.state_code;
  elsif v_me.role = 'regional_coordinator' then
    v_state := v_me.state_code;
    p_region := v_me.region_id;
    if p_region is null then return '[]'::jsonb; end if;
  else
    raise exception 'This is for regional fair directors and state directors.';
  end if;

  if p_region is not null then
    select coalesce(array_agg(public.fg_county_key(c)), '{}') into v_keys
    from public.state_regions r, unnest(r.counties) c where r.id = p_region;
  end if;

  return coalesce((
    select jsonb_agg(public.fg_school_json(s) order by s.name)
    from public.region_schools s
    where s.state_code = v_state
      and (p_region is null
           or s.region_id = p_region
           or (s.region_id is null and public.fg_county_key(s.county) = any (v_keys)))
  ), '[]'::jsonb);
end;
$$;

grant execute on function public.fg_region_schools(char, uuid) to authenticated;


-- ---------------------------------------------------------------------
-- PART 4 - INVITING A SCHOOL OR A STUDENT CLUB LEADER
-- ---------------------------------------------------------------------
-- The link goes to the school's contact email. Grade rules for the
-- school's county travel with the invitation, so the notice is in the
-- email, on the accept page, and on record as having been given.

create or replace function public.fg_invite_school(p_school_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_s      public.region_schools;
  v_role   text;
  v_token  text;
  v_inv    public.role_invites;
  v_rules  jsonb;
begin
  select * into v_s from public.region_schools where id = p_school_id for update;
  if not found then raise exception 'That school no longer exists. Reload the page.'; end if;
  if not public.fg_can_manage_schools(v_s.state_code, v_s.region_id) then
    raise exception 'You can only invite schools you manage.';
  end if;
  if v_s.contact_email is null then
    raise exception 'Add a contact email for % first.', v_s.name;
  end if;

  v_role  := case v_s.kind when 'student_club' then 'ambassador' else 'teacher' end;
  v_rules := public.fg_grade_rules_for(v_s.state_code, v_s.county);

  -- Only the newest link for a school works.
  update public.role_invites set revoked_at = now(), revoked_by = auth.uid()
   where (school_id = v_s.id or (lower(email) = v_s.contact_email and role = v_role))
     and accepted_at is null and revoked_at is null;

  v_token := translate(rtrim(encode(gen_random_bytes(32), 'base64'), '='), '+/', '-_');

  insert into public.role_invites (role, email, full_name, state_code, region_id, school_id,
                                   notices, token_hash, created_by, expires_at)
  values (v_role, v_s.contact_email, v_s.contact_name, v_s.state_code, v_s.region_id, v_s.id,
          v_rules, public.fg_invite_hash(v_token), auth.uid(), now() + interval '30 days')
  returning * into v_inv;

  update public.region_schools set invite_id = v_inv.id, invited_at = now() where id = v_s.id;

  return jsonb_build_object(
    'id', v_inv.id, 'token', v_token, 'role', v_inv.role, 'email', v_inv.email,
    'full_name', v_inv.full_name, 'state_code', v_inv.state_code,
    'region_id', v_inv.region_id,
    'region_name', (select name from public.state_regions where id = v_inv.region_id),
    'school_id', v_s.id, 'school_name', v_s.name, 'kind', v_s.kind,
    'notices', v_rules, 'expires_at', v_inv.expires_at);
end;
$$;

grant execute on function public.fg_invite_school(uuid) to authenticated;

-- The accept page's preview, now knowing about schools and notices.
create or replace function public.fg_invite_preview(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = public, extensions
as $$
  select jsonb_build_object(
    'role', i.role,
    'state_code', i.state_code,
    'region_name', r.name,
    'school_name', s.name,
    'school_kind', s.kind,
    'school_county', s.county,
    'notices', coalesce(i.notices, '[]'::jsonb),
    'full_name', i.full_name,
    'email_hint', public.fg_mask_email(i.email),
    'expires_at', i.expires_at,
    'status', case when i.revoked_at  is not null then 'revoked'
                   when i.accepted_at is not null then 'accepted'
                   when i.awaiting_guardian_at is not null then 'awaiting_guardian'
                   when i.expires_at < now()      then 'expired'
                   else 'open' end)
  from public.role_invites i
  left join public.state_regions r on r.id = i.region_id
  left join public.region_schools s on s.id = i.school_id
  where i.token_hash = public.fg_invite_hash(p_token);
$$;

grant execute on function public.fg_invite_preview(text) to anon, authenticated;


-- ---------------------------------------------------------------------
-- PART 5 - ACCEPTING, WITH AGE AND PERMISSION CHECKS
-- ---------------------------------------------------------------------

-- What each person agreed to, and when. The record a school or parent
-- can be shown. A date of birth is never stored: only the age band it
-- put the person in.
create table if not exists public.invite_attestations (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid references auth.users(id) on delete set null,
  invite_id           uuid references public.role_invites(id) on delete set null,
  role                text not null,
  age_band            text check (age_band in ('13-17','18+')),
  terms_version       text not null default '2026-11',
  attested            jsonb not null default '{}',
  guardian_consent_id uuid,
  created_at          timestamptz not null default now()
);

alter table public.invite_attestations enable row level security;
drop policy if exists "invite_attestations_read" on public.invite_attestations;
create policy "invite_attestations_read" on public.invite_attestations
  for select to authenticated using (user_id = auth.uid() or public.fg_is_admin());

-- Guardian permission is reused for club leaders under 18.
alter table public.guardian_consents add column if not exists purpose text not null default 'mentorship';
alter table public.guardian_consents add column if not exists invite_id uuid;

-- Gives a club leader or school contact their role once everything is in
-- place. Pre-approved: the invitation is the approval.
create or replace function public.fg_finish_school_invite(p_invite_id uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv   public.role_invites;
  v_email text;
  v_name  text;
  v_s     public.region_schools;
begin
  select * into v_inv from public.role_invites where id = p_invite_id for update;
  if not found or v_inv.accepted_at is not null or v_inv.revoked_at is not null then return; end if;
  select email, coalesce(raw_user_meta_data ->> 'name', raw_user_meta_data ->> 'full_name')
    into v_email, v_name from auth.users where id = p_user;
  select * into v_s from public.region_schools where id = v_inv.school_id;
  v_name := coalesce(v_inv.full_name, v_name, split_part(v_email, '@', 1));

  insert into public.user_roles (user_id, role, full_name, state_code, region_id)
  values (p_user, v_inv.role, v_name, v_inv.state_code, v_inv.region_id)
  on conflict (user_id) do update
    set role = excluded.role, state_code = excluded.state_code, region_id = excluded.region_id,
        full_name = coalesce(user_roles.full_name, excluded.full_name);

  -- Teacher and club leader portals open once a request is 'active'.
  insert into public.portal_requests (name, email, school, type, status, data)
  values (v_name, lower(v_email), coalesce(v_s.name, ''), v_inv.role, 'active',
          jsonb_build_object('source', 'regional_invite', 'invite_id', v_inv.id,
                             'school_id', v_inv.school_id, 'school', coalesce(v_s.name, ''),
                             'county', v_s.county, 'state', v_inv.state_code));

  update public.role_invites set accepted_at = now(), accepted_by = p_user where id = v_inv.id;
  update public.region_schools set joined_user_id = p_user, joined_at = now(),
         fair_status = case when fair_status in ('unknown','no_fair') then 'interested' else fair_status end
   where id = v_inv.school_id;
end;
$$;

revoke all on function public.fg_finish_school_invite(uuid, uuid) from public, anon, authenticated;

drop function if exists public.fg_accept_invite(text);

create or replace function public.fg_accept_invite(p_token text, p_details jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_email   text;
  v_name    text;
  v_role    text;
  v_inv     public.role_invites;
  d         jsonb := coalesce(p_details, '{}'::jsonb);
  v_bd      date;
  v_age     int;
  v_gname   text;
  v_gemail  text;
  v_consent public.guardian_consents;
  v_school  text;
begin
  select email into v_email from auth.users where id = auth.uid();
  if v_email is null then raise exception 'Sign in first.'; end if;

  select * into v_inv from public.role_invites
  where token_hash = public.fg_invite_hash(p_token) for update;

  if not found then
    raise exception 'This invitation link is not valid. Check that the whole link was copied.';
  end if;
  if v_inv.accepted_at is not null then
    if v_inv.accepted_by = auth.uid() then
      return jsonb_build_object('role', v_inv.role, 'state_code', v_inv.state_code,
                                'region_id', v_inv.region_id, 'already', true);
    end if;
    raise exception 'This invitation has already been used.';
  end if;
  if v_inv.revoked_at is not null then
    raise exception 'This invitation was withdrawn. Ask whoever sent it for a new link.';
  end if;
  if v_inv.expires_at < now() and v_inv.awaiting_guardian_at is null then
    raise exception 'This invitation expired on %. Ask whoever sent it for a new link.',
      to_char(v_inv.expires_at, 'FMMonth FMDD, YYYY');
  end if;
  if lower(trim(v_email)) <> lower(v_inv.email) then
    raise exception 'This invitation was sent to %. You are signed in as %. Sign out and sign in with the invited address.',
      public.fg_mask_email(v_inv.email), v_email;
  end if;
  if v_inv.role = 'regional_coordinator' and v_inv.region_id is null then
    raise exception 'The region this invitation was for has been deleted. Ask for a new link.';
  end if;

  select role into v_role from public.user_roles where user_id = auth.uid();
  if v_role = 'admin' then
    raise exception 'You are an admin, which already covers everything. Nothing to accept.';
  end if;

  -- ── State director / regional fair director: unchanged ─────────────
  if v_inv.role in ('state_director', 'regional_coordinator') then
    v_name := coalesce(v_inv.full_name, auth.jwt() -> 'user_metadata' ->> 'name', split_part(v_email, '@', 1));
    insert into public.user_roles (user_id, role, full_name, state_code, region_id)
    values (auth.uid(), v_inv.role, v_name, v_inv.state_code, v_inv.region_id)
    on conflict (user_id) do update
      set role = excluded.role, state_code = excluded.state_code, region_id = excluded.region_id,
          full_name = coalesce(user_roles.full_name, excluded.full_name);
    update public.role_invites set accepted_at = now(), accepted_by = auth.uid() where id = v_inv.id;
    return jsonb_build_object('role', v_inv.role, 'state_code', v_inv.state_code,
                              'region_id', v_inv.region_id, 'previous_role', v_role);
  end if;

  -- ── School contact (teacher) ───────────────────────────────────────
  if v_inv.role = 'teacher' then
    if coalesce(d->>'terms', '') <> 'true' or coalesce(d->>'privacy', '') <> 'true' then
      raise exception 'Please agree to the Terms of Service and the Privacy Policy.';
    end if;
    if coalesce(d->>'adult_staff', '') <> 'true' then
      raise exception 'Please confirm you are 18 or older and work at or volunteer with this school.';
    end if;
    insert into public.invite_attestations (user_id, invite_id, role, age_band, attested)
    values (auth.uid(), v_inv.id, 'teacher', '18+',
            jsonb_build_object('terms', true, 'privacy', true, 'adult_staff', true,
                               'notices_seen', coalesce(v_inv.notices, '[]'::jsonb)));
    perform public.fg_finish_school_invite(v_inv.id, auth.uid());
    return jsonb_build_object('role', 'teacher', 'previous_role', v_role, 'notices', v_inv.notices);
  end if;

  -- ── Student club leader (ambassador) ───────────────────────────────
  -- Already waiting on a parent: hand back the same permission link.
  if v_inv.awaiting_guardian_at is not null then
    select * into v_consent from public.guardian_consents where id = v_inv.guardian_consent_id;
    if found and v_consent.signed_at is not null and v_consent.revoked_at is null then
      perform public.fg_finish_school_invite(v_inv.id, auth.uid());
      return jsonb_build_object('role', 'ambassador', 'previous_role', v_role);
    end if;
    if found and v_consent.revoked_at is null then
      return jsonb_build_object('role', 'ambassador', 'pending_guardian', true,
        'consent_token', v_consent.token, 'guardian_email_hint', public.fg_mask_email(v_consent.guardian_email));
    end if;
  end if;

  -- First time through (or the parent withdrew): every agreement again.
  if coalesce(d->>'terms', '') <> 'true' or coalesce(d->>'privacy', '') <> 'true' then
    raise exception 'Please agree to the Terms of Service and the Privacy Policy.';
  end if;

  begin
    v_bd := (d->>'birthdate')::date;
  exception when others then
    raise exception 'Enter your date of birth.';
  end;
  if v_bd is null then raise exception 'Enter your date of birth.'; end if;
  if v_bd > current_date or v_bd < current_date - interval '100 years' then
    raise exception 'That date of birth does not look right.';
  end if;
  v_age := extract(year from age(current_date, v_bd))::int;
  if v_age < 13 then
    raise exception 'Student club leaders must be 13 or older. You can still join FairGame as a student with a parent''s permission - ask your teacher, or email fairgameinitiative@outlook.com.';
  end if;
  if coalesce(d->>'conduct', '') <> 'true' or coalesce(d->>'school_ok', '') <> 'true' then
    raise exception 'Please agree to the club leader code of conduct and confirm your school knows about the club.';
  end if;

  select name into v_school from public.region_schools where id = v_inv.school_id;

  if v_age >= 18 then
    insert into public.invite_attestations (user_id, invite_id, role, age_band, attested)
    values (auth.uid(), v_inv.id, 'ambassador', '18+',
            jsonb_build_object('terms', true, 'privacy', true, 'conduct', true, 'school_ok', true,
                               'age_13_plus', true, 'notices_seen', coalesce(v_inv.notices, '[]'::jsonb)));
    perform public.fg_finish_school_invite(v_inv.id, auth.uid());
    return jsonb_build_object('role', 'ambassador', 'previous_role', v_role, 'notices', v_inv.notices);
  end if;

  -- 13 to 17: a parent or guardian gives permission first.
  v_gname  := nullif(trim(coalesce(d->>'guardian_name', '')), '');
  v_gemail := nullif(lower(trim(coalesce(d->>'guardian_email', ''))), '');
  if v_gname is null or v_gemail is null or v_gemail !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'Because you are under 18, enter your parent or guardian''s name and email so they can give permission.';
  end if;
  if v_gemail = lower(trim(v_email)) then
    raise exception 'Your parent or guardian''s email has to be their own address, not yours.';
  end if;

  insert into public.guardian_consents (student_user_id, student_name, student_email, student_grade,
    guardian_name, guardian_email, purpose, invite_id, policy_version, consent_text, sent_at)
  values (auth.uid(),
          coalesce(nullif(trim(coalesce(d->>'student_name', '')), ''), v_inv.full_name, split_part(v_email, '@', 1)),
          lower(v_email), nullif(trim(coalesce(d->>'grade', '')), ''),
          v_gname, v_gemail, 'club_leader', v_inv.id, '2026-11-club',
          'Permission for the student to lead a FairGame science fair club at ' || coalesce(v_school, 'their school') || '.',
          now())
  returning * into v_consent;

  update public.role_invites
     set awaiting_guardian_at = now(), guardian_consent_id = v_consent.id, accepted_by = auth.uid()
   where id = v_inv.id;

  insert into public.invite_attestations (user_id, invite_id, role, age_band, attested, guardian_consent_id)
  values (auth.uid(), v_inv.id, 'ambassador', '13-17',
          jsonb_build_object('terms', true, 'privacy', true, 'conduct', true, 'school_ok', true,
                             'age_13_plus', true, 'notices_seen', coalesce(v_inv.notices, '[]'::jsonb)),
          v_consent.id);

  return jsonb_build_object('role', 'ambassador', 'pending_guardian', true,
    'consent_token', v_consent.token, 'guardian_email_hint', public.fg_mask_email(v_gemail));
end;
$$;

grant execute on function public.fg_accept_invite(text, jsonb) to authenticated;

-- A parent signing (or withdrawing) a club leader permission opens (or
-- closes) the account.
create or replace function public.fg_club_consent_changed()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_inv public.role_invites;
begin
  if new.purpose <> 'club_leader' then return new; end if;
  if new.signed_at is not null and old.signed_at is null and new.revoked_at is null then
    select * into v_inv from public.role_invites where guardian_consent_id = new.id;
    if found and new.student_user_id is not null then
      perform public.fg_finish_school_invite(v_inv.id, new.student_user_id);
    end if;
  elsif new.revoked_at is not null and old.revoked_at is null and new.student_user_id is not null then
    update public.user_roles set role = 'inactive'
     where user_id = new.student_user_id and role = 'ambassador';
  end if;
  return new;
end;
$$;

drop trigger if exists guardian_consents_club on public.guardian_consents;
create trigger guardian_consents_club after update on public.guardian_consents
  for each row execute function public.fg_club_consent_changed();

-- What guardian-permission.html shows a parent. No account needed; the
-- token in the link is the key, and it reveals only first-name-level detail.
create or replace function public.fg_club_consent_lookup(p_token uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'student_name', c.student_name, 'student_grade', c.student_grade,
    'guardian_name', c.guardian_name, 'school_name', s.name,
    'notices', coalesce(i.notices, '[]'::jsonb),
    'signed_at', c.signed_at, 'revoked_at', c.revoked_at,
    'expired', c.token_expires_at < now())
  from public.guardian_consents c
  left join public.role_invites i on i.id = c.invite_id
  left join public.region_schools s on s.id = i.school_id
  where c.token = p_token and c.purpose = 'club_leader';
$$;

grant execute on function public.fg_club_consent_lookup(uuid) to anon, authenticated;

-- For the signed-in student: their pending permission, so the page (or
-- the email function) can resend the link to the parent.
create or replace function public.fg_my_club_consent()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('token', c.token, 'guardian_name', c.guardian_name,
    'guardian_email', c.guardian_email, 'student_name', c.student_name,
    'school_name', s.name, 'signed_at', c.signed_at)
  from public.guardian_consents c
  left join public.role_invites i on i.id = c.invite_id
  left join public.region_schools s on s.id = i.school_id
  where c.student_user_id = auth.uid() and c.purpose = 'club_leader' and c.revoked_at is null
  order by c.created_at desc
  limit 1;
$$;

grant execute on function public.fg_my_club_consent() to authenticated;


-- ---------------------------------------------------------------------
-- PART 6 - ONBOARDING ANSWERS AND PLAN PROGRESS
-- ---------------------------------------------------------------------

create table if not exists public.user_onboarding (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  role         text,
  answers      jsonb not null default '{}',
  progress     jsonb not null default '{}',
  completed_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

drop trigger if exists user_onboarding_touch on public.user_onboarding;
create trigger user_onboarding_touch before update on public.user_onboarding
  for each row execute function public.fg_touch_updated_at();

alter table public.user_onboarding enable row level security;

drop policy if exists "user_onboarding_own" on public.user_onboarding;
create policy "user_onboarding_own" on public.user_onboarding
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "user_onboarding_admin_read" on public.user_onboarding;
create policy "user_onboarding_admin_read" on public.user_onboarding
  for select to authenticated using (public.fg_is_admin());

grant select, insert, update on public.user_onboarding to authenticated;

-- What people say they are struggling with, counted, for the admin.
create or replace function public.fg_onboarding_summary()
returns table (role text, struggle text, people bigint)
language sql
stable
security definer
set search_path = public
as $$
  select o.role, s.value, count(*)
  from public.user_onboarding o,
       jsonb_array_elements_text(coalesce(o.answers -> 'struggles', '[]'::jsonb)) s
  where public.fg_is_admin()
  group by o.role, s.value
  order by o.role, count(*) desc;
$$;

grant execute on function public.fg_onboarding_summary() to authenticated;

-- ---------------------------------------------------------------------
-- UNDO (only if you need to take this migration back out)
-- ---------------------------------------------------------------------
-- drop trigger if exists guardian_consents_club on public.guardian_consents;
-- drop table if exists public.user_onboarding, public.invite_attestations;
-- alter table public.role_invites drop constraint if exists role_invites_school_fk;
-- drop table if exists public.region_schools, public.fair_grade_rules;
