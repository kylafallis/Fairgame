-- 27: Fair director portal and student registration into a fair.
--
-- First two items of the plan to replace paid fair platforms:
--   1. A director (teacher, state or regional staff, or admin) creates a
--      fair FairGame runs: dates, grades, divisions, categories, team size
--      and a registration window. Each fair gets a short join code that
--      the director hands to students; fairs are not listed publicly.
--   2. A student registers a project into that fair with the code, names
--      their teacher and up to two teammates (who must already have
--      student accounts), and the teacher and then the director approve.
--
-- Separate from fair_events (the public directory of fairs we track) so a
-- hosted fair never changes a verified directory row. fair_event_id links
-- the two when a hosted fair also has a directory listing.
--
-- Nothing here is reachable with the public site key: every table is
-- revoked from anon, and students write only through the functions below,
-- which check the registration window, grade range and team size.

begin;

-- ---------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------

create table if not exists public.hosted_fairs (
  id                    uuid primary key default gen_random_uuid(),
  name                  text not null check (length(btrim(name)) between 3 and 140),
  level                 text not null default 'school'
                          check (level in ('school','district','regional','state')),
  host_org              text check (length(host_org) <= 200),
  state_code            char(2),
  city                  text check (length(city) <= 100),
  county                text check (length(county) <= 100),
  fair_date             date,
  registration_opens    date,
  registration_deadline date,
  grade_min             smallint not null default 6  check (grade_min between 1 and 12),
  grade_max             smallint not null default 12 check (grade_max between 1 and 12),
  max_team_size         smallint not null default 3  check (max_team_size between 1 and 3),
  divisions             text[] not null default '{}',
  status                text not null default 'draft'
                          check (status in ('draft','open','closed','archived')),
  join_code             text not null unique
                          default upper(substr(replace(gen_random_uuid()::text,'-',''), 1, 6)),
  advances_to           uuid references public.hosted_fairs(id) on delete set null,
  fair_event_id         uuid references public.fair_events(id) on delete set null,
  created_by            uuid not null default auth.uid() references auth.users(id),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  check (grade_max >= grade_min),
  check (registration_deadline is null or registration_opens is null
         or registration_deadline >= registration_opens)
);

create table if not exists public.fair_directors (
  fair_id    uuid not null references public.hosted_fairs(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  role       text not null default 'director' check (role in ('director','co_director')),
  added_by   uuid default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (fair_id, user_id)
);
create index if not exists fair_directors_user_idx on public.fair_directors (user_id);

create table if not exists public.fair_categories (
  id         uuid primary key default gen_random_uuid(),
  fair_id    uuid not null references public.hosted_fairs(id) on delete cascade,
  name       text not null check (length(btrim(name)) between 2 and 100),
  code       text check (length(code) <= 12),
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  unique (fair_id, name)
);

create table if not exists public.fair_entries (
  id              uuid primary key default gen_random_uuid(),
  fair_id         uuid not null references public.hosted_fairs(id) on delete cascade,
  category_id     uuid references public.fair_categories(id) on delete set null,
  division        text check (length(division) <= 60),
  title           text not null check (length(btrim(title)) between 3 and 200),
  abstract        text check (length(abstract) <= 3000),
  status          text not null default 'submitted'
                    check (status in ('submitted','teacher_approved','accepted','returned','withdrawn')),
  teacher_user_id uuid references auth.users(id) on delete set null,
  teacher_email   text check (length(teacher_email) <= 320),
  teacher_note    text check (length(teacher_note) <= 1000),
  director_note   text check (length(director_note) <= 1000),
  entry_number    text check (length(entry_number) <= 20),
  created_by      uuid not null default auth.uid() references auth.users(id),
  submitted_at    timestamptz not null default now(),
  decided_at      timestamptz,
  decided_by      uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists fair_entries_fair_idx on public.fair_entries (fair_id, status);
create index if not exists fair_entries_teacher_idx on public.fair_entries (teacher_user_id);

-- One row per student on a project. Guardian details are kept here only
-- so the parent permission step (next) knows whom to ask; nothing else
-- about the family is collected.
create table if not exists public.fair_entry_members (
  entry_id        uuid not null references public.fair_entries(id) on delete cascade,
  student_user_id uuid not null references auth.users(id) on delete cascade,
  full_name       text not null check (length(btrim(full_name)) between 1 and 120),
  grade           smallint check (grade between 1 and 12),
  school          text check (length(school) <= 200),
  guardian_name   text check (length(guardian_name) <= 120),
  guardian_email  text check (length(guardian_email) <= 320),
  is_lead         boolean not null default false,
  created_at      timestamptz not null default now(),
  primary key (entry_id, student_user_id)
);
create index if not exists fair_entry_members_student_idx on public.fair_entry_members (student_user_id);

create or replace function public.fg_touch_updated_at_27() returns trigger
language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end; $$;

drop trigger if exists hosted_fairs_touch on public.hosted_fairs;
create trigger hosted_fairs_touch before update on public.hosted_fairs
  for each row execute function public.fg_touch_updated_at_27();
drop trigger if exists fair_entries_touch on public.fair_entries;
create trigger fair_entries_touch before update on public.fair_entries
  for each row execute function public.fg_touch_updated_at_27();

-- ---------------------------------------------------------------------
-- 2. Helpers
-- ---------------------------------------------------------------------

create or replace function public.fg_is_fair_director(p_fair uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.fg_is_admin()
      or exists (select 1 from public.fair_directors d
                 where d.fair_id = p_fair and d.user_id = auth.uid());
$$;

-- Who may start a fair: approved teachers, state and regional staff, admins.
create or replace function public.fg_can_host_fair()
returns boolean language sql stable security definer set search_path = public as $$
  select case public.fg_role()
    when 'admin' then true
    when 'state_director' then true
    when 'regional_coordinator' then true
    when 'teacher' then coalesce(public.fg_my_request_status('teacher'), 'active') = 'active'
    else false end;
$$;

-- Used by the row policies below. Kept in security definer functions so
-- the entries and members policies do not read each other's tables
-- through RLS, which Postgres reports as infinite recursion.
create or replace function public.fg_is_entry_member(p_entry uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.fair_entry_members m
                 where m.entry_id = p_entry and m.student_user_id = auth.uid());
$$;

create or replace function public.fg_can_review_entry(p_entry uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.fair_entries e
                 where e.id = p_entry
                   and (e.teacher_user_id = auth.uid() or public.fg_is_fair_director(e.fair_id)));
$$;

create or replace function public.fg_registration_open(f public.hosted_fairs)
returns boolean language sql stable set search_path = public as $$
  select f.status = 'open'
     and (f.registration_opens is null
          or (now() at time zone 'America/New_York')::date >= f.registration_opens)
     and (f.registration_deadline is null
          or (now() at time zone 'America/New_York')::date <= f.registration_deadline);
$$;

-- ---------------------------------------------------------------------
-- 3. Row level security
-- ---------------------------------------------------------------------

alter table public.hosted_fairs       enable row level security;
alter table public.fair_directors     enable row level security;
alter table public.fair_categories    enable row level security;
alter table public.fair_entries       enable row level security;
alter table public.fair_entry_members enable row level security;

revoke all on public.hosted_fairs, public.fair_directors, public.fair_categories,
              public.fair_entries, public.fair_entry_members from public, anon, authenticated;

-- Directors read and edit their own fairs. Creating one goes through
-- fg_create_hosted_fair so the creator is always made its director.
-- Directors may change the settings only; the join code, creator and
-- links to other fairs stay as created.
grant select on public.hosted_fairs to authenticated;
grant update (name, level, host_org, state_code, city, county, fair_date,
              registration_opens, registration_deadline, grade_min, grade_max,
              max_team_size, divisions, status) on public.hosted_fairs to authenticated;
drop policy if exists hosted_fairs_director_read on public.hosted_fairs;
create policy hosted_fairs_director_read on public.hosted_fairs
  for select to authenticated using (public.fg_is_fair_director(id));
drop policy if exists hosted_fairs_director_edit on public.hosted_fairs;
create policy hosted_fairs_director_edit on public.hosted_fairs
  for update to authenticated using (public.fg_is_fair_director(id))
  with check (public.fg_is_fair_director(id));

grant select on public.fair_directors to authenticated;
drop policy if exists fair_directors_read on public.fair_directors;
create policy fair_directors_read on public.fair_directors
  for select to authenticated using (user_id = auth.uid() or public.fg_is_fair_director(fair_id));

grant select, insert, update, delete on public.fair_categories to authenticated;
drop policy if exists fair_categories_director on public.fair_categories;
create policy fair_categories_director on public.fair_categories
  for all to authenticated using (public.fg_is_fair_director(fair_id))
  with check (public.fg_is_fair_director(fair_id));

-- Entries and members are read through the functions below; directors
-- and teachers may also read the rows directly for exports.
grant select on public.fair_entries to authenticated;
drop policy if exists fair_entries_read on public.fair_entries;
create policy fair_entries_read on public.fair_entries
  for select to authenticated using (
    public.fg_is_fair_director(fair_id)
    or teacher_user_id = auth.uid()
    or public.fg_is_entry_member(id));

grant select on public.fair_entry_members to authenticated;
drop policy if exists fair_entry_members_read on public.fair_entry_members;
create policy fair_entry_members_read on public.fair_entry_members
  for select to authenticated using (
    student_user_id = auth.uid() or public.fg_can_review_entry(entry_id));

-- ---------------------------------------------------------------------
-- 4. Director functions
-- ---------------------------------------------------------------------

-- ISEF's 22 categories, as listed on societyforscience.org in Dec 2026, used by "Use ISEF categories".
create or replace function public.fg_isef_categories()
returns table (code text, name text) language sql immutable as $$
  values ('ANIM','Animal Sciences'), ('BEHA','Behavioral and Social Sciences'),
         ('BCHM','Biochemistry'), ('BMED','Biomedical and Health Sciences'),
         ('ENBM','Biomedical Engineering'), ('CELL','Cellular and Molecular Biology'),
         ('CHEM','Chemistry'), ('CBIO','Computational Biology and Bioinformatics'),
         ('EAEV','Earth and Environmental Sciences'), ('EBED','Embedded Systems'),
         ('EGSD','Energy: Sustainable Materials and Design'),
         ('ETSD','Engineering Technology: Statics and Dynamics'),
         ('ENEV','Environmental Engineering'), ('MATS','Materials Science'),
         ('MATH','Mathematics'), ('MCRO','Microbiology'), ('PHYS','Physics and Astronomy'),
         ('PLNT','Plant Sciences'), ('ROBO','Robotics and Intelligent Machines'),
         ('SFTD','Software Design'), ('TECA','Technology Enhances the Arts'),
         ('TMED','Translational Medical Science');
$$;

create or replace function public.fg_create_hosted_fair(
  p_name text, p_level text default 'school', p_host_org text default null,
  p_state_code text default null, p_fair_date date default null,
  p_use_isef_categories boolean default true)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_state text;
begin
  if auth.uid() is null or not public.fg_can_host_fair() then
    raise exception 'Only approved teachers and fair staff can start a fair here.'
      using errcode = '42501';
  end if;
  v_state := upper(nullif(btrim(coalesce(p_state_code, '')), ''));
  if v_state is null then
    select state_code into v_state from public.user_roles where user_id = auth.uid();
  end if;
  insert into public.hosted_fairs (name, level, host_org, state_code, fair_date, created_by)
  values (btrim(p_name), coalesce(p_level, 'school'), nullif(btrim(p_host_org), ''),
          v_state, p_fair_date, auth.uid())
  returning id into v_id;
  insert into public.fair_directors (fair_id, user_id, role) values (v_id, auth.uid(), 'director');
  if p_use_isef_categories then
    insert into public.fair_categories (fair_id, name, code, sort_order)
    select v_id, c.name, c.code, (row_number() over (order by c.name))::smallint
    from public.fg_isef_categories() c;
  end if;
  return v_id;
end; $$;

-- Add a co-director by the email of an existing teacher, staff or admin account.
create or replace function public.fg_add_fair_director(p_fair uuid, p_email text)
returns text language plpgsql security definer set search_path = public as $$
declare v_user uuid; v_role text;
begin
  if not public.fg_is_fair_director(p_fair) then
    raise exception 'Not a director of this fair.' using errcode = '42501';
  end if;
  select u.id, r.role into v_user, v_role
  from auth.users u left join public.user_roles r on r.user_id = u.id
  where lower(u.email) = lower(btrim(p_email)) limit 1;
  if v_user is null or v_role not in ('teacher','state_director','regional_coordinator','admin') then
    return 'not_found';
  end if;
  insert into public.fair_directors (fair_id, user_id, role)
  values (p_fair, v_user, 'co_director') on conflict do nothing;
  return 'added';
end; $$;

-- Every entry in a fair, with its students, for the director's table.
create or replace function public.fg_fair_entries(p_fair uuid)
returns table (
  id uuid, entry_number text, title text, abstract text, status text,
  category text, division text, teacher_email text, teacher_note text,
  director_note text, submitted_at timestamptz, members jsonb)
language sql stable security definer set search_path = public as $$
  select e.id, e.entry_number, e.title, e.abstract, e.status, c.name, e.division,
         coalesce(tu.email, e.teacher_email), e.teacher_note, e.director_note, e.submitted_at,
         coalesce((select jsonb_agg(jsonb_build_object(
                     'name', m.full_name, 'grade', m.grade, 'school', m.school,
                     'guardian_name', m.guardian_name, 'guardian_email', m.guardian_email,
                     'lead', m.is_lead) order by m.is_lead desc, m.full_name)
                   from public.fair_entry_members m where m.entry_id = e.id), '[]'::jsonb)
  from public.fair_entries e
  left join public.fair_categories c on c.id = e.category_id
  left join auth.users tu on tu.id = e.teacher_user_id
  where e.fair_id = p_fair and public.fg_is_fair_director(p_fair)
  order by e.submitted_at;
$$;

-- ---------------------------------------------------------------------
-- 5. Student functions
-- ---------------------------------------------------------------------

-- What a student needs to see before registering, by join code only.
create or replace function public.fg_fair_by_code(p_code text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', f.id, 'name', f.name, 'level', f.level, 'host_org', f.host_org,
    'fair_date', f.fair_date, 'registration_opens', f.registration_opens,
    'registration_deadline', f.registration_deadline,
    'grade_min', f.grade_min, 'grade_max', f.grade_max,
    'max_team_size', f.max_team_size, 'divisions', f.divisions,
    'open', public.fg_registration_open(f),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name)
                                             order by c.sort_order, c.name)
                            from public.fair_categories c where c.fair_id = f.id), '[]'::jsonb))
  from public.hosted_fairs f
  where f.join_code = upper(btrim(p_code)) and f.status in ('open','closed')
    and auth.uid() is not null;
$$;

create or replace function public.fg_register_entry(
  p_code text, p_title text, p_category uuid, p_division text, p_abstract text,
  p_full_name text, p_grade smallint, p_school text,
  p_guardian_name text, p_guardian_email text,
  p_teacher_email text, p_teammate_emails text[] default '{}')
returns uuid language plpgsql security definer set search_path = public as $$
declare
  f public.hosted_fairs; v_entry uuid; v_teacher uuid; v_mate uuid; v_email text;
  v_mates uuid[] := '{}';
begin
  if auth.uid() is null or public.fg_role() is distinct from 'student' then
    raise exception 'Only student accounts can register a project.' using errcode = '42501';
  end if;
  select * into f from public.hosted_fairs where join_code = upper(btrim(p_code));
  if f.id is null then raise exception 'No fair has that code.'; end if;
  if not public.fg_registration_open(f) then
    raise exception 'Registration for this fair is not open.';
  end if;
  if p_grade is null or p_grade < f.grade_min or p_grade > f.grade_max then
    raise exception 'This fair is for grades % to %.', f.grade_min, f.grade_max;
  end if;
  if p_category is not null and not exists (
      select 1 from public.fair_categories where id = p_category and fair_id = f.id) then
    raise exception 'Pick a category from this fair.';
  end if;
  if coalesce(array_length(f.divisions, 1), 0) > 0
     and (p_division is null or not (p_division = any(f.divisions))) then
    raise exception 'Pick a division from this fair.';
  end if;
  if coalesce(array_length(p_teammate_emails, 1), 0) + 1 > f.max_team_size then
    raise exception 'Teams in this fair can have at most % students.', f.max_team_size;
  end if;
  if exists (select 1 from public.fair_entry_members m join public.fair_entries e on e.id = m.entry_id
             where e.fair_id = f.id and m.student_user_id = auth.uid() and e.status <> 'withdrawn') then
    raise exception 'You already have a project registered in this fair.';
  end if;

  -- Teammates must already have student accounts and no other entry here.
  foreach v_email in array coalesce(p_teammate_emails, '{}') loop
    continue when nullif(btrim(v_email), '') is null;
    select u.id into v_mate from auth.users u join public.user_roles r on r.user_id = u.id
    where lower(u.email) = lower(btrim(v_email)) and r.role = 'student';
    if v_mate is null or v_mate = auth.uid() then
      raise exception 'No student account was found for %. Ask them to sign up first.', btrim(v_email);
    end if;
    if exists (select 1 from public.fair_entry_members m join public.fair_entries e on e.id = m.entry_id
               where e.fair_id = f.id and m.student_user_id = v_mate and e.status <> 'withdrawn') then
      raise exception '% is already on a project in this fair.', btrim(v_email);
    end if;
    v_mates := v_mates || v_mate;
  end loop;

  select u.id into v_teacher from auth.users u join public.user_roles r on r.user_id = u.id
  where lower(u.email) = lower(btrim(coalesce(p_teacher_email, ''))) and r.role = 'teacher';

  insert into public.fair_entries (fair_id, category_id, division, title, abstract,
                                   teacher_user_id, teacher_email)
  values (f.id, p_category, nullif(btrim(p_division), ''), btrim(p_title),
          nullif(btrim(p_abstract), ''), v_teacher, nullif(lower(btrim(p_teacher_email)), ''))
  returning id into v_entry;

  insert into public.fair_entry_members (entry_id, student_user_id, full_name, grade, school,
                                         guardian_name, guardian_email, is_lead)
  values (v_entry, auth.uid(), btrim(p_full_name), p_grade, nullif(btrim(p_school), ''),
          nullif(btrim(p_guardian_name), ''), nullif(lower(btrim(p_guardian_email)), ''), true);

  -- Teammates appear with the name on their account; they add their own
  -- grade and guardian through fg_update_my_member_details.
  insert into public.fair_entry_members (entry_id, student_user_id, full_name, is_lead)
  select v_entry, m, coalesce(nullif(r.full_name, ''), split_part(u.email, '@', 1)), false
  from unnest(v_mates) m
  join auth.users u on u.id = m
  left join public.user_roles r on r.user_id = m;

  return v_entry;
end; $$;

-- A student's own entries, with teammates' names only.
create or replace function public.fg_my_fair_entries()
returns table (id uuid, fair_name text, fair_date date, title text, abstract text, status text,
               category text, division text, teacher_note text, director_note text,
               is_lead boolean, my_grade smallint, my_guardian_name text,
               my_guardian_email text, team text[], can_edit boolean)
language sql stable security definer set search_path = public as $$
  select e.id, f.name, f.fair_date, e.title, e.abstract, e.status, c.name, e.division,
         e.teacher_note, e.director_note, me.is_lead, me.grade, me.guardian_name, me.guardian_email,
         array(select m.full_name from public.fair_entry_members m
               where m.entry_id = e.id order by m.is_lead desc, m.full_name),
         me.is_lead and e.status in ('submitted','returned') and public.fg_registration_open(f)
  from public.fair_entry_members me
  join public.fair_entries e on e.id = me.entry_id
  join public.hosted_fairs f on f.id = e.fair_id
  left join public.fair_categories c on c.id = e.category_id
  where me.student_user_id = auth.uid()
  order by e.submitted_at desc;
$$;

-- The lead student edits the title or abstract while the window is open.
-- A returned entry goes back to submitted for another look.
create or replace function public.fg_update_my_entry(p_entry uuid, p_title text, p_abstract text)
returns void language plpgsql security definer set search_path = public as $$
declare f public.hosted_fairs;
begin
  select hf.* into f from public.fair_entries e join public.hosted_fairs hf on hf.id = e.fair_id
  join public.fair_entry_members m on m.entry_id = e.id and m.student_user_id = auth.uid() and m.is_lead
  where e.id = p_entry and e.status in ('submitted','returned');
  if f.id is null then raise exception 'This project can no longer be edited.'; end if;
  if not public.fg_registration_open(f) then raise exception 'Registration has closed.'; end if;
  update public.fair_entries
     set title = btrim(p_title), abstract = nullif(btrim(p_abstract), ''),
         status = 'submitted', submitted_at = now()
   where id = p_entry;
end; $$;

-- Each student fills in their own grade and guardian.
create or replace function public.fg_update_my_member_details(
  p_entry uuid, p_grade smallint, p_guardian_name text, p_guardian_email text)
returns void language plpgsql security definer set search_path = public as $$
declare f public.hosted_fairs;
begin
  select hf.* into f from public.fair_entries e join public.hosted_fairs hf on hf.id = e.fair_id
   where e.id = p_entry and e.status <> 'withdrawn';
  if f.id is null then raise exception 'This project can no longer be changed.'; end if;
  if p_grade is null or p_grade < f.grade_min or p_grade > f.grade_max then
    raise exception 'This fair is for grades % to %.', f.grade_min, f.grade_max;
  end if;
  update public.fair_entry_members
     set grade = p_grade, guardian_name = nullif(btrim(p_guardian_name), ''),
         guardian_email = nullif(lower(btrim(p_guardian_email)), '')
   where entry_id = p_entry and student_user_id = auth.uid();
  if not found then raise exception 'Not your project.'; end if;
end; $$;

-- ---------------------------------------------------------------------
-- 6. Approvals
-- ---------------------------------------------------------------------

-- Entries waiting on, or decided by, the signed-in teacher.
create or replace function public.fg_teacher_fair_entries()
returns table (id uuid, fair_name text, title text, abstract text, status text,
               category text, students text[], teacher_note text, submitted_at timestamptz)
language sql stable security definer set search_path = public as $$
  select e.id, f.name, e.title, e.abstract, e.status, c.name,
         array(select m.full_name from public.fair_entry_members m
               where m.entry_id = e.id order by m.is_lead desc, m.full_name),
         e.teacher_note, e.submitted_at
  from public.fair_entries e
  join public.hosted_fairs f on f.id = e.fair_id
  left join public.fair_categories c on c.id = e.category_id
  where e.teacher_user_id = auth.uid()
  order by (e.status = 'submitted') desc, e.submitted_at desc;
$$;

-- Actions: teacher_approve and return (teacher, while submitted);
-- accept, return and withdraw (director); withdraw (lead student).
create or replace function public.fg_decide_entry(p_entry uuid, p_action text, p_note text default null)
returns text language plpgsql security definer set search_path = public as $$
declare e public.fair_entries; v_dir boolean; v_teacher boolean; v_lead boolean; v_new text;
        v_code text; v_seq int;
begin
  select * into e from public.fair_entries where id = p_entry;
  if e.id is null then raise exception 'Project not found.'; end if;
  v_dir := public.fg_is_fair_director(e.fair_id);
  v_teacher := coalesce(e.teacher_user_id = auth.uid(), false);
  v_lead := exists (select 1 from public.fair_entry_members
                    where entry_id = e.id and student_user_id = auth.uid() and is_lead);

  if p_action = 'teacher_approve' and v_teacher and e.status = 'submitted' then
    v_new := 'teacher_approved';
    update public.fair_entries set status = v_new, teacher_note = nullif(btrim(p_note), '') where id = e.id;
  elsif p_action = 'return' and v_teacher and not v_dir and e.status = 'submitted' then
    v_new := 'returned';
    update public.fair_entries set status = v_new, teacher_note = nullif(btrim(p_note), '') where id = e.id;
  elsif p_action = 'accept' and v_dir and e.status in ('submitted','teacher_approved') then
    v_new := 'accepted';
    if e.entry_number is null then
      -- Numbered by category in the order accepted, e.g. CHEM-004.
      select coalesce(c.code, 'P') into v_code from public.fair_categories c where c.id = e.category_id;
      select count(*) + 1 into v_seq from public.fair_entries x
       where x.fair_id = e.fair_id and x.entry_number is not null
         and x.category_id is not distinct from e.category_id;
      e.entry_number := coalesce(v_code, 'P') || '-' || lpad(v_seq::text, 3, '0');
    end if;
    update public.fair_entries
       set status = v_new, director_note = nullif(btrim(p_note), ''),
           decided_at = now(), decided_by = auth.uid(), entry_number = e.entry_number
     where id = e.id;
  elsif p_action = 'return' and v_dir and e.status in ('submitted','teacher_approved','accepted') then
    v_new := 'returned';
    update public.fair_entries set status = v_new, director_note = nullif(btrim(p_note), ''),
           decided_at = now(), decided_by = auth.uid() where id = e.id;
  elsif p_action = 'withdraw' and (v_dir or v_lead) and e.status <> 'withdrawn' then
    v_new := 'withdrawn';
    update public.fair_entries set status = v_new, decided_at = now(), decided_by = auth.uid()
     where id = e.id;
  else
    raise exception 'That change is not allowed for this project right now.' using errcode = '42501';
  end if;
  return v_new;
end; $$;

-- ---------------------------------------------------------------------
-- 7. Grants and audit
-- ---------------------------------------------------------------------

revoke all on function public.fg_is_fair_director(uuid), public.fg_can_host_fair(),
  public.fg_is_entry_member(uuid), public.fg_can_review_entry(uuid),
  public.fg_create_hosted_fair(text, text, text, text, date, boolean),
  public.fg_add_fair_director(uuid, text), public.fg_fair_entries(uuid),
  public.fg_fair_by_code(text),
  public.fg_register_entry(text, text, uuid, text, text, text, smallint, text, text, text, text, text[]),
  public.fg_my_fair_entries(), public.fg_update_my_entry(uuid, text, text),
  public.fg_update_my_member_details(uuid, smallint, text, text),
  public.fg_teacher_fair_entries(), public.fg_decide_entry(uuid, text, text),
  public.fg_registration_open(public.hosted_fairs), public.fg_touch_updated_at_27()
  from public, anon;

grant execute on function public.fg_is_fair_director(uuid), public.fg_can_host_fair(),
  public.fg_is_entry_member(uuid), public.fg_can_review_entry(uuid),
  public.fg_create_hosted_fair(text, text, text, text, date, boolean),
  public.fg_add_fair_director(uuid, text), public.fg_fair_entries(uuid),
  public.fg_fair_by_code(text),
  public.fg_register_entry(text, text, uuid, text, text, text, smallint, text, text, text, text, text[]),
  public.fg_my_fair_entries(), public.fg_update_my_entry(uuid, text, text),
  public.fg_update_my_member_details(uuid, smallint, text, text),
  public.fg_teacher_fair_entries(), public.fg_decide_entry(uuid, text, text),
  public.fg_isef_categories()
  to authenticated;

drop trigger if exists audit_fair_directors on public.fair_directors;
create trigger audit_fair_directors after insert or update or delete on public.fair_directors
  for each row execute function public.fg_audit_row('fair_id', 'user_id', 'role');

drop trigger if exists audit_fair_entries on public.fair_entries;
create trigger audit_fair_entries after update or delete on public.fair_entries
  for each row execute function public.fg_audit_row('id', 'status', 'decided_by', 'entry_number');

commit;
