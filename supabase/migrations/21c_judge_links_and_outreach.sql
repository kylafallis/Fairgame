-- ---------------------------------------------------------------------
-- MIGRATION 22 - DIRECTOR JUDGE LINKS AND THE OUTREACH EMAIL TAB
-- ---------------------------------------------------------------------
-- Run after 21. Safe to run more than once.
--
-- PART 1  Each state director and regional fair director gets their own
--         judge sign-up link: /volunteer?src=dir-xxxxxxxx#judge. The
--         volunteer form already saves ?src= on every application
--         (judges.signup_source, migration 15), so the link needs no
--         change to the form, and the director can see how many judges
--         signed up through it.
-- PART 2  Outreach. Directors write an email from a template on their
--         dashboard and either copy it or send it to the people FairGame
--         already has for their area: judges, school contacts, student
--         club leaders, and (for a state director) their regional fair
--         directors.
--
--         Judges' addresses are never shown to directors (migration 18's
--         promise). The send-outreach Edge Function looks recipients up
--         with the service key through fg_outreach_recipients, which no
--         browser can call, and gives each person their own copy. Every
--         send is logged with its full text, capped in size and number,
--         skips anyone on email_suppressions, and carries a one-click
--         unsubscribe link.


-- ---------------------------------------------------------------------
-- PART 1 - JUDGE SIGN-UP LINKS
-- ---------------------------------------------------------------------

create table if not exists public.judge_signup_links (
  code        text primary key check (code ~ '^dir-[a-z0-9]{8}$'),
  owner       uuid not null references auth.users(id) on delete cascade,
  state_code  char(2) not null check (state_code ~ '^[A-Z]{2}$'),
  region_id   uuid references public.state_regions(id) on delete set null,
  created_at  timestamptz not null default now()
);

create index if not exists judge_signup_links_owner_idx on public.judge_signup_links (owner);

alter table public.judge_signup_links enable row level security;
drop policy if exists "judge_signup_links_read" on public.judge_signup_links;
create policy "judge_signup_links_read" on public.judge_signup_links
  for select to authenticated using (owner = auth.uid() or public.fg_is_admin());

-- Where the caller may work: admin anywhere (state/region as asked),
-- director their state (any region in it, or all of it), regional fair
-- director their own region. Raises for anyone else.
create or replace function public.fg_director_scope(p_user uuid, p_state char(2), p_region uuid)
returns table (state_code char(2), region_id uuid, is_regional boolean, role text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_role  text;
  v_state char(2);
  v_reg   uuid;
begin
  select ur.role, ur.state_code, ur.region_id into v_role, v_state, v_reg
  from public.user_roles ur where ur.user_id = p_user;

  if v_role = 'admin' then
    v_state := upper(p_state);
    v_reg := p_region;
  elsif v_role = 'state_director' then
    v_reg := p_region;
  elsif v_role = 'regional_coordinator' then
    if v_reg is null then raise exception 'Your region was removed. Ask your state director to add you to another one.'; end if;
  else
    raise exception 'This is for state directors and regional fair directors.';
  end if;

  if v_state is null or v_state !~ '^[A-Z]{2}$' then raise exception 'Pick a state.'; end if;
  if v_reg is not null and not exists (select 1 from public.state_regions r where r.id = v_reg and r.state_code = v_state) then
    raise exception 'That region is not in %.', v_state;
  end if;
  return query select v_state, v_reg, v_reg is not null, v_role;
end;
$$;

revoke all on function public.fg_director_scope(uuid, char, uuid) from public, anon, authenticated;

-- The caller's link for this state / region, made the first time it is
-- asked for, with how many judges have applied through it.
create or replace function public.fg_my_judge_link(p_state char(2), p_region uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sc   record;
  v_code text;
begin
  select * into v_sc from public.fg_director_scope(auth.uid(), p_state, p_region);

  select l.code into v_code from public.judge_signup_links l
  where l.owner = auth.uid() and l.state_code = v_sc.state_code
    and l.region_id is not distinct from v_sc.region_id
  order by l.created_at limit 1;

  if v_code is null then
    loop
      v_code := 'dir-' || substr(md5(random()::text || clock_timestamp()::text), 1, 8);
      begin
        insert into public.judge_signup_links (code, owner, state_code, region_id)
        values (v_code, auth.uid(), v_sc.state_code, v_sc.region_id);
        exit;
      exception when unique_violation then
        -- try another code
      end;
    end loop;
  end if;

  return jsonb_build_object(
    'code', v_code,
    'path', '/volunteer?src=' || v_code || '#judge',
    'state_code', v_sc.state_code,
    'region_id', v_sc.region_id,
    'signups', (select count(*) from public.judges j where j.signup_source = v_code),
    'active',  (select count(*) from public.judges j where j.signup_source = v_code and j.status = 'active'));
end;
$$;

grant execute on function public.fg_my_judge_link(char, uuid) to authenticated;

-- For the volunteer form's welcome line. Reveals only the area name.
create or replace function public.fg_judge_link_info(p_code text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('state_code', l.state_code, 'region_name', r.name)
  from public.judge_signup_links l
  left join public.state_regions r on r.id = l.region_id
  where l.code = lower(p_code);
$$;

grant execute on function public.fg_judge_link_info(text) to anon, authenticated;


-- ---------------------------------------------------------------------
-- PART 2 - OUTREACH
-- ---------------------------------------------------------------------

create table if not exists public.outreach_sends (
  id              uuid primary key default gen_random_uuid(),
  sender          uuid references auth.users(id) on delete set null,
  state_code      char(2) not null,
  region_id       uuid references public.state_regions(id) on delete set null,
  audience        text not null check (audience in ('judges','schools','clubs','directors','everyone')),
  topic           text,
  subject         text not null,
  body            text not null,
  test            boolean not null default false,
  recipient_count int not null default 0,
  sent_count      int not null default 0,
  failed_count    int not null default 0,
  created_at      timestamptz not null default now()
);

create index if not exists outreach_sends_sender_idx on public.outreach_sends (sender, created_at desc);
create index if not exists outreach_sends_state_idx  on public.outreach_sends (state_code, created_at desc);

create table if not exists public.outreach_recipients (
  id              uuid primary key default gen_random_uuid(),
  send_id         uuid not null references public.outreach_sends(id) on delete cascade,
  email           text not null,
  kind            text,
  token           uuid not null default gen_random_uuid() unique,
  delivered       boolean,
  unsubscribed_at timestamptz
);

create index if not exists outreach_recipients_send_idx on public.outreach_recipients (send_id);

-- Written only by the Edge Function (service key). Admins can read
-- everything; a sender can read their own sends but not the address list.
alter table public.outreach_sends enable row level security;
alter table public.outreach_recipients enable row level security;
drop policy if exists "outreach_sends_read" on public.outreach_sends;
create policy "outreach_sends_read" on public.outreach_sends
  for select to authenticated using (sender = auth.uid() or public.fg_is_admin());
drop policy if exists "outreach_recipients_admin" on public.outreach_recipients;
create policy "outreach_recipients_admin" on public.outreach_recipients
  for select to authenticated using (public.fg_is_admin());

comment on table public.outreach_sends is
  'Emails directors sent from the Outreach tab, with their full text. Written by the send-outreach Edge Function only.';

-- Everyone a director may email, for one audience. Service key only:
-- the result includes judges'' addresses, which directors never see.
create or replace function public.fg_outreach_recipients(p_user uuid, p_audience text, p_state char(2), p_region uuid default null)
returns table (email text, first_name text, kind text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_sc   record;
  v_keys text[];
begin
  select * into v_sc from public.fg_director_scope(p_user, p_state, p_region);
  if v_sc.region_id is not null then
    select coalesce(array_agg(public.fg_county_key(c)), '{}') into v_keys
    from public.state_regions r, unnest(r.counties) c where r.id = v_sc.region_id;
  end if;

  return query
  with pool as (
    select j.email::text as email, split_part(trim(coalesce(j.name, '')), ' ', 1) as first_name, 'judge'::text as kind
    from public.judges j
    where p_audience in ('judges', 'everyone')
      and j.state_code = v_sc.state_code and j.status = 'active'
      and coalesce(to_jsonb(j) ->> 'country', 'US') = 'US'
      and (v_keys is null or public.fg_county_key(j.county) = any (v_keys))
    union all
    select s.contact_email, split_part(trim(coalesce(s.contact_name, '')), ' ', 1),
           case s.kind when 'student_club' then 'club' else 'school' end
    from public.region_schools s
    where ((p_audience in ('schools', 'everyone') and s.kind = 'school')
        or (p_audience in ('clubs', 'everyone') and s.kind = 'student_club'))
      and s.state_code = v_sc.state_code
      and (v_sc.region_id is null or s.region_id = v_sc.region_id
           or (s.region_id is null and public.fg_county_key(s.county) = any (v_keys)))
    union all
    select u.email::text, split_part(trim(coalesce(ur.full_name, '')), ' ', 1), 'director'
    from public.user_roles ur join auth.users u on u.id = ur.user_id
    where p_audience = 'directors' and v_sc.role in ('admin', 'state_director')
      and ur.role = 'regional_coordinator' and ur.state_code = v_sc.state_code
      and (v_sc.region_id is null or ur.region_id = v_sc.region_id)
  )
  select distinct on (lower(trim(p.email))) lower(trim(p.email)), nullif(p.first_name, ''), p.kind
  from pool p
  where p.email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'
    and not exists (select 1 from public.email_suppressions x where lower(x.email::text) = lower(trim(p.email)))
  order by lower(trim(p.email)), p.kind;
end;
$$;

revoke all on function public.fg_outreach_recipients(uuid, text, char, uuid) from public, anon, authenticated;
grant execute on function public.fg_outreach_recipients(uuid, text, char, uuid) to service_role;

-- How many people each audience reaches. Counts only, for the page.
create or replace function public.fg_outreach_counts(p_state char(2), p_region uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_sc  record;
  v_out jsonb := '{}';
  a     text;
begin
  select * into v_sc from public.fg_director_scope(auth.uid(), p_state, p_region);
  foreach a in array array['judges','schools','clubs','directors','everyone'] loop
    v_out := v_out || jsonb_build_object(a,
      (select count(*) from public.fg_outreach_recipients(auth.uid(), a, p_state, p_region)));
  end loop;
  return v_out || jsonb_build_object('can_email_directors', v_sc.role in ('admin', 'state_director'),
                                     'state_code', v_sc.state_code, 'region_id', v_sc.region_id);
end;
$$;

grant execute on function public.fg_outreach_counts(char, uuid) to authenticated;

-- Past sends for the page: the caller's own, plus (for a state director
-- or admin) everything sent in their state.
create or replace function public.fg_outreach_history(p_state char(2), p_region uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare v_sc record;
begin
  select * into v_sc from public.fg_director_scope(auth.uid(), p_state, p_region);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', o.id, 'audience', o.audience, 'topic', o.topic, 'subject', o.subject, 'test', o.test,
      'recipient_count', o.recipient_count, 'sent_count', o.sent_count, 'failed_count', o.failed_count,
      'created_at', o.created_at, 'mine', o.sender = auth.uid(),
      'sender_name', (select full_name from public.user_roles where user_id = o.sender))
      order by o.created_at desc)
    from (select * from public.outreach_sends o2
          where o2.state_code = v_sc.state_code
            and (o2.sender = auth.uid() or (v_sc.role in ('admin', 'state_director') and v_sc.region_id is null))
          order by o2.created_at desc limit 50) o
  ), '[]'::jsonb);
end;
$$;

grant execute on function public.fg_outreach_history(char, uuid) to authenticated;

-- One-click unsubscribe from the link in every outreach email.
create or replace function public.fg_outreach_unsubscribe(p_token uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare v_email text;
begin
  select email into v_email from public.outreach_recipients where token = p_token;
  if v_email is null then return null; end if;
  update public.outreach_recipients set unsubscribed_at = coalesce(unsubscribed_at, now())
   where lower(email) = lower(v_email);
  insert into public.email_suppressions (email, reason, source)
  values (v_email, 'unsubscribed', 'outreach')
  on conflict (email) do nothing;
  return public.fg_mask_email(v_email);
end;
$$;

grant execute on function public.fg_outreach_unsubscribe(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------
-- UNDO
-- ---------------------------------------------------------------------
-- drop table if exists public.outreach_recipients, public.outreach_sends, public.judge_signup_links;
