-- 30: Online judging and scoring for fairs FairGame hosts (migration 27).
--
-- Third item of the plan to replace paid fair platforms, after the director
-- portal (27) and parent permission. Directors set a rubric, add judges by
-- the email of their FairGame account, assign judges to accepted projects
-- (automatically or by hand), and open judging. Judges score on a phone at
-- judge-score.html. Directors watch progress, see each category ranked with
-- ties, missing scores and wide disagreements flagged, then close judging and
-- download a certificate list for the mail merge. Once results are published,
-- students see their award and the judges' written feedback.
--
-- Judges see project numbers, titles, abstracts and categories only, never
-- student names, schools or guardians: blind judging, and nothing about the
-- minors in a fair leaves the director's view.
--
-- Every table is revoked from anon and authenticated. All reads and writes go
-- through the functions below, which check the caller's place in the fair.
--
-- Default rubric: FairGame Judging Rubric and Score Sheet (Drive, Nov 2026),
-- five criteria scored 0 to 10, weighted 30/30/15/15/10.

begin;

-- ---------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------

alter table public.hosted_fairs
  add column if not exists judging_status text not null default 'setup'
    check (judging_status in ('setup','open','closed','published')),
  add column if not exists judges_per_entry smallint not null default 3
    check (judges_per_entry between 1 and 6),
  add column if not exists results_published_at timestamptz;

create table if not exists public.fair_rubric_criteria (
  id          uuid primary key default gen_random_uuid(),
  fair_id     uuid not null references public.hosted_fairs(id) on delete cascade,
  name        text not null check (length(btrim(name)) between 2 and 80),
  description text check (length(description) <= 300),
  weight      numeric(5,2) not null check (weight > 0 and weight <= 100),
  max_score   smallint not null default 10 check (max_score between 1 and 100),
  sort_order  smallint not null default 0,
  unique (fair_id, name)
);

create table if not exists public.fair_judges (
  fair_id    uuid not null references public.hosted_fairs(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  added_by   uuid default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (fair_id, user_id)
);
create index if not exists fair_judges_user_idx on public.fair_judges (user_id);

create table if not exists public.fair_judge_assignments (
  entry_id      uuid not null references public.fair_entries(id) on delete cascade,
  judge_user_id uuid not null,
  fair_id       uuid not null,
  created_at    timestamptz not null default now(),
  primary key (entry_id, judge_user_id),
  foreign key (fair_id, judge_user_id) references public.fair_judges(fair_id, user_id) on delete cascade
);
create index if not exists fair_judge_assignments_judge_idx
  on public.fair_judge_assignments (fair_id, judge_user_id);

create table if not exists public.fair_scores (
  entry_id      uuid not null,
  judge_user_id uuid not null,
  fair_id       uuid not null references public.hosted_fairs(id) on delete cascade,
  scores        jsonb not null default '{}'::jsonb,
  total         numeric(6,2) check (total between 0 and 100),
  strength      text check (length(strength) <= 500),
  next_step     text check (length(next_step) <= 500),
  conflict      boolean not null default false,
  status        text not null default 'draft' check (status in ('draft','submitted')),
  submitted_at  timestamptz,
  updated_at    timestamptz not null default now(),
  primary key (entry_id, judge_user_id),
  foreign key (entry_id, judge_user_id)
    references public.fair_judge_assignments(entry_id, judge_user_id) on delete cascade
);
create index if not exists fair_scores_fair_idx on public.fair_scores (fair_id, status);

alter table public.fair_rubric_criteria   enable row level security;
alter table public.fair_judges            enable row level security;
alter table public.fair_judge_assignments enable row level security;
alter table public.fair_scores            enable row level security;
revoke all on public.fair_rubric_criteria, public.fair_judges,
              public.fair_judge_assignments, public.fair_scores
  from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. Helpers
-- ---------------------------------------------------------------------

create or replace function public.fg_is_fair_judge(p_fair uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.fair_judges j
                 where j.fair_id = p_fair and j.user_id = auth.uid());
$$;

create or replace function public.fg_require_fair_director(p_fair uuid)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.fg_is_fair_director(p_fair) then
    raise exception 'Not a director of this fair.' using errcode = '42501';
  end if;
end; $$;

-- Weighted total out of 100 from {criterion_id: score}. Null if any criterion is unscored.
create or replace function public.fg_score_total(p_fair uuid, p_scores jsonb)
returns numeric language sql stable security definer set search_path = public as $$
  select case
    when count(*) = 0 or count(*) filter (where not (p_scores ? c.id::text)) > 0 then null
    else round(100 * sum((p_scores ->> c.id::text)::numeric / c.max_score * c.weight) / sum(c.weight), 2)
  end
  from public.fair_rubric_criteria c where c.fair_id = p_fair;
$$;

create or replace function public.fg_seed_default_rubric(p_fair uuid)
returns void language sql security definer set search_path = public as $$
  insert into public.fair_rubric_criteria (fair_id, name, description, weight, max_score, sort_order)
  values
    (p_fair, 'Scientific Thought / Engineering Goals', 'Problem definition, background research, a clear hypothesis or objectives', 30, 10, 1),
    (p_fair, 'Creative Ability', 'Original idea, quality of design, problem solving along the way', 30, 10, 2),
    (p_fair, 'Thoroughness', 'Complete work, attention to detail, replicated trials', 15, 10, 3),
    (p_fair, 'Skill', 'Lab technique, quality of data collection, proper use of equipment', 15, 10, 4),
    (p_fair, 'Clarity', 'Board organization, verbal presentation, answers to questions', 10, 10, 5)
  on conflict (fair_id, name) do nothing;
$$;

-- ---------------------------------------------------------------------
-- 3. Director: rubric, judges, assignments, status
-- ---------------------------------------------------------------------

-- Everything the judging page needs in one call.
create or replace function public.fg_judging_overview(p_fair uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare f public.hosted_fairs; v_avg numeric;
begin
  perform public.fg_require_fair_director(p_fair);
  select * into f from public.hosted_fairs where id = p_fair;
  select avg(total) into v_avg from public.fair_scores
   where fair_id = p_fair and status = 'submitted' and not conflict;
  return jsonb_build_object(
    'fair', jsonb_build_object('id', f.id, 'name', f.name, 'fair_date', f.fair_date,
                               'judging_status', f.judging_status,
                               'judges_per_entry', f.judges_per_entry,
                               'results_published_at', f.results_published_at),
    'rubric', coalesce((select jsonb_agg(jsonb_build_object(
                 'id', c.id, 'name', c.name, 'description', c.description,
                 'weight', c.weight, 'max_score', c.max_score) order by c.sort_order, c.name)
               from public.fair_rubric_criteria c where c.fair_id = p_fair), '[]'::jsonb),
    'rubric_locked', exists (select 1 from public.fair_scores s
                             where s.fair_id = p_fair and s.status = 'submitted'),
    'fair_average', round(v_avg, 2),
    'judges', coalesce((select jsonb_agg(jsonb_build_object(
                 'user_id', j.user_id,
                 'name', coalesce(nullif(u.raw_user_meta_data ->> 'name', ''), split_part(u.email, '@', 1)),
                 'email', u.email,
                 'assigned', (select count(*) from public.fair_judge_assignments a
                              where a.fair_id = p_fair and a.judge_user_id = j.user_id),
                 'submitted', (select count(*) from public.fair_scores s
                               where s.fair_id = p_fair and s.judge_user_id = j.user_id and s.status = 'submitted'),
                 'average_given', (select round(avg(s.total), 2) from public.fair_scores s
                                   where s.fair_id = p_fair and s.judge_user_id = j.user_id
                                     and s.status = 'submitted' and not s.conflict))
                 order by u.email)
               from public.fair_judges j join auth.users u on u.id = j.user_id
               where j.fair_id = p_fair), '[]'::jsonb),
    'entries', coalesce((select jsonb_agg(jsonb_build_object(
                 'id', e.id, 'entry_number', e.entry_number, 'title', e.title,
                 'category', c.name, 'division', e.division,
                 'judges', coalesce((select jsonb_agg(jsonb_build_object(
                              'user_id', a.judge_user_id,
                              'status', coalesce(s.status, 'not_started'),
                              'conflict', coalesce(s.conflict, false))
                              order by a.created_at)
                            from public.fair_judge_assignments a
                            left join public.fair_scores s
                              on s.entry_id = a.entry_id and s.judge_user_id = a.judge_user_id
                            where a.entry_id = e.id), '[]'::jsonb))
                 order by e.entry_number nulls last, e.title)
               from public.fair_entries e
               left join public.fair_categories c on c.id = e.category_id
               where e.fair_id = p_fair and e.status = 'accepted'), '[]'::jsonb));
end; $$;

-- Replace the rubric. Allowed until the first score is submitted; drafts are cleared.
create or replace function public.fg_set_rubric(p_fair uuid, p_criteria jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare v_item jsonb; v_i int := 0;
begin
  perform public.fg_require_fair_director(p_fair);
  if exists (select 1 from public.fair_scores where fair_id = p_fair and status = 'submitted') then
    raise exception 'Judges have already submitted scores, so the rubric can no longer change.'
      using errcode = '42501';
  end if;
  if jsonb_typeof(p_criteria) <> 'array' or jsonb_array_length(p_criteria) not between 1 and 12 then
    raise exception 'A rubric needs between 1 and 12 criteria.';
  end if;
  delete from public.fair_scores where fair_id = p_fair;
  delete from public.fair_rubric_criteria where fair_id = p_fair;
  for v_item in select * from jsonb_array_elements(p_criteria) loop
    v_i := v_i + 1;
    insert into public.fair_rubric_criteria (fair_id, name, description, weight, max_score, sort_order)
    values (p_fair, btrim(v_item ->> 'name'), nullif(btrim(coalesce(v_item ->> 'description', '')), ''),
            (v_item ->> 'weight')::numeric, coalesce((v_item ->> 'max_score')::smallint, 10), v_i);
  end loop;
  return v_i;
end; $$;

create or replace function public.fg_use_default_rubric(p_fair uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.fg_require_fair_director(p_fair);
  if not exists (select 1 from public.fair_rubric_criteria where fair_id = p_fair) then
    perform public.fg_seed_default_rubric(p_fair);
  end if;
end; $$;

-- Add a judge by the email of their FairGame account. Students can't judge.
create or replace function public.fg_add_fair_judge(p_fair uuid, p_email text)
returns text language plpgsql security definer set search_path = public as $$
declare v_user uuid; v_role text;
begin
  perform public.fg_require_fair_director(p_fair);
  select u.id, r.role into v_user, v_role
  from auth.users u left join public.user_roles r on r.user_id = u.id
  where lower(u.email) = lower(btrim(p_email)) limit 1;
  if v_user is null then return 'not_found'; end if;
  if v_role is null or v_role not in ('judge','teacher','mentor','ambassador',
                                       'state_director','regional_coordinator','admin') then
    return 'not_allowed';
  end if;
  insert into public.fair_judges (fair_id, user_id) values (p_fair, v_user) on conflict do nothing;
  return 'added';
end; $$;

create or replace function public.fg_remove_fair_judge(p_fair uuid, p_user uuid)
returns text language plpgsql security definer set search_path = public as $$
begin
  perform public.fg_require_fair_director(p_fair);
  if exists (select 1 from public.fair_scores
             where fair_id = p_fair and judge_user_id = p_user and status = 'submitted') then
    return 'has_scores';
  end if;
  delete from public.fair_judges where fair_id = p_fair and user_id = p_user;
  return 'removed';
end; $$;

-- Give every accepted project up to p_per_entry judges. Judges with the
-- lightest load go first; among equals, a judge already in the project's
-- category is preferred, so categories tend to share a judging team. A
-- teacher never judges their own students' project.
create or replace function public.fg_auto_assign_judges(p_fair uuid, p_per_entry smallint default null)
returns int language plpgsql security definer set search_path = public as $$
declare v_per smallint; v_added int := 0; v_n int; e record;
begin
  perform public.fg_require_fair_director(p_fair);
  if p_per_entry is not null then
    update public.hosted_fairs set judges_per_entry = p_per_entry where id = p_fair;
  end if;
  select judges_per_entry into v_per from public.hosted_fairs where id = p_fair;
  for e in select x.id, x.teacher_user_id, x.category_id from public.fair_entries x
            where x.fair_id = p_fair and x.status = 'accepted'
            order by x.category_id, x.entry_number nulls last, x.id loop
    insert into public.fair_judge_assignments (entry_id, judge_user_id, fair_id)
    select e.id, j.user_id, p_fair
    from public.fair_judges j
    where j.fair_id = p_fair
      and j.user_id is distinct from e.teacher_user_id
      and not exists (select 1 from public.fair_judge_assignments a
                      where a.entry_id = e.id and a.judge_user_id = j.user_id)
    order by (select count(*) from public.fair_judge_assignments a
              where a.fair_id = p_fair and a.judge_user_id = j.user_id),
             (select count(*) from public.fair_judge_assignments a
              join public.fair_entries y on y.id = a.entry_id
              where a.fair_id = p_fair and a.judge_user_id = j.user_id
                and y.category_id is not distinct from e.category_id) desc,
             j.user_id
    limit greatest(0, v_per - (select count(*) from public.fair_judge_assignments a
                               where a.entry_id = e.id));
    get diagnostics v_n = row_count;
    v_added := v_added + v_n;
  end loop;
  return v_added;
end; $$;

-- Add or remove one judge on one project by hand.
create or replace function public.fg_set_judge_assignment(p_entry uuid, p_judge uuid, p_assigned boolean)
returns text language plpgsql security definer set search_path = public as $$
declare e public.fair_entries;
begin
  select * into e from public.fair_entries where id = p_entry;
  if e.id is null then raise exception 'Project not found.'; end if;
  perform public.fg_require_fair_director(e.fair_id);
  if p_assigned then
    if e.status <> 'accepted' then return 'not_accepted'; end if;
    if p_judge = e.teacher_user_id then return 'own_student'; end if;
    if not exists (select 1 from public.fair_judges where fair_id = e.fair_id and user_id = p_judge) then
      return 'not_a_judge';
    end if;
    insert into public.fair_judge_assignments (entry_id, judge_user_id, fair_id)
    values (p_entry, p_judge, e.fair_id) on conflict do nothing;
    return 'assigned';
  end if;
  if exists (select 1 from public.fair_scores where entry_id = p_entry
             and judge_user_id = p_judge and status = 'submitted' and not conflict) then
    return 'has_score';
  end if;
  delete from public.fair_judge_assignments where entry_id = p_entry and judge_user_id = p_judge;
  return 'removed';
end; $$;

create or replace function public.fg_set_judging_status(p_fair uuid, p_status text)
returns text language plpgsql security definer set search_path = public as $$
begin
  perform public.fg_require_fair_director(p_fair);
  if p_status not in ('setup','open','closed','published') then
    raise exception 'Unknown judging status.';
  end if;
  if p_status = 'open' then
    if not exists (select 1 from public.fair_rubric_criteria where fair_id = p_fair) then
      return 'no_rubric';
    end if;
    if not exists (select 1 from public.fair_judge_assignments where fair_id = p_fair) then
      return 'no_assignments';
    end if;
  end if;
  update public.hosted_fairs
     set judging_status = p_status,
         results_published_at = case when p_status = 'published' then now()
                                     when p_status in ('setup','open') then null
                                     else results_published_at end
   where id = p_fair;
  return p_status;
end; $$;

-- ---------------------------------------------------------------------
-- 4. Judges
-- ---------------------------------------------------------------------

-- The judge's fairs, rubric and assigned projects, with their own scores.
-- No student names, schools or guardians.
create or replace function public.fg_my_judging()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'fair_id', f.id, 'name', f.name, 'fair_date', f.fair_date,
    'judging_status', f.judging_status,
    'rubric', coalesce((select jsonb_agg(jsonb_build_object(
                 'id', c.id, 'name', c.name, 'description', c.description,
                 'weight', c.weight, 'max_score', c.max_score) order by c.sort_order, c.name)
               from public.fair_rubric_criteria c where c.fair_id = f.id), '[]'::jsonb),
    'projects', coalesce((select jsonb_agg(jsonb_build_object(
                 'entry_id', e.id, 'entry_number', e.entry_number, 'title', e.title,
                 'abstract', e.abstract, 'category', c.name, 'division', e.division,
                 'scores', coalesce(s.scores, '{}'::jsonb), 'total', s.total,
                 'strength', s.strength, 'next_step', s.next_step,
                 'conflict', coalesce(s.conflict, false),
                 'status', coalesce(s.status, 'not_started'))
                 order by e.entry_number nulls last, e.title)
               from public.fair_judge_assignments a
               join public.fair_entries e on e.id = a.entry_id and e.status = 'accepted'
               left join public.fair_categories c on c.id = e.category_id
               left join public.fair_scores s on s.entry_id = a.entry_id and s.judge_user_id = a.judge_user_id
               where a.fair_id = f.id and a.judge_user_id = auth.uid()), '[]'::jsonb))
    order by f.fair_date desc nulls last, f.name), '[]'::jsonb)
  from public.hosted_fairs f
  join public.fair_judges j on j.fair_id = f.id and j.user_id = auth.uid()
  where f.judging_status in ('open','closed','published');
$$;

-- Save a draft or submit. Judges can change a submitted score until judging closes.
-- A judge who knows the student marks a conflict instead of scoring.
create or replace function public.fg_save_score(
  p_entry uuid, p_scores jsonb, p_strength text default null, p_next_step text default null,
  p_conflict boolean default false, p_submit boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_fair uuid; v_status text; v_total numeric; c record; v_val numeric; v_clean jsonb := '{}'::jsonb;
begin
  select a.fair_id into v_fair from public.fair_judge_assignments a
   where a.entry_id = p_entry and a.judge_user_id = auth.uid();
  if v_fair is null then
    raise exception 'This project is not assigned to you.' using errcode = '42501';
  end if;
  select judging_status into v_status from public.hosted_fairs where id = v_fair;
  if v_status <> 'open' then
    raise exception 'Judging is not open for this fair right now.' using errcode = '42501';
  end if;
  if p_scores is not null and jsonb_typeof(p_scores) <> 'object' then
    raise exception 'Scores must be an object.';
  end if;

  -- Keep only this fair's criteria, each within 0 and its maximum, in half points.
  for c in select id, name, max_score from public.fair_rubric_criteria where fair_id = v_fair loop
    if p_scores ? c.id::text and jsonb_typeof(p_scores -> c.id::text) = 'number' then
      v_val := (p_scores ->> c.id::text)::numeric;
      if v_val < 0 or v_val > c.max_score or v_val * 2 <> trunc(v_val * 2) then
        raise exception '% must be between 0 and %.', c.name, c.max_score;
      end if;
      v_clean := v_clean || jsonb_build_object(c.id::text, v_val);
    end if;
  end loop;

  v_total := case when coalesce(p_conflict, false) then null else public.fg_score_total(v_fair, v_clean) end;
  if p_submit and not coalesce(p_conflict, false) and v_total is null then
    raise exception 'Score every criterion before submitting.';
  end if;

  insert into public.fair_scores as s (entry_id, judge_user_id, fair_id, scores, total, strength,
                                       next_step, conflict, status, submitted_at, updated_at)
  values (p_entry, auth.uid(), v_fair, v_clean, v_total,
          nullif(btrim(coalesce(p_strength, '')), ''), nullif(btrim(coalesce(p_next_step, '')), ''),
          coalesce(p_conflict, false),
          case when p_submit then 'submitted' else 'draft' end,
          case when p_submit then now() end, now())
  on conflict (entry_id, judge_user_id) do update
     set scores = excluded.scores, total = excluded.total, strength = excluded.strength,
         next_step = excluded.next_step, conflict = excluded.conflict,
         status = case when p_submit then 'submitted' else s.status end,
         submitted_at = case when p_submit then now() else s.submitted_at end,
         updated_at = now();

  return (select jsonb_build_object('status', status, 'total', total)
          from public.fair_scores where entry_id = p_entry and judge_user_id = auth.uid());
end; $$;

-- ---------------------------------------------------------------------
-- 5. Results, certificates and feedback
-- ---------------------------------------------------------------------

-- One row per accepted project, ranked within category and division.
-- flags: unassigned, missing_scores, conflict, single_score (ranked on
-- one judge alone), wide_spread (judges more
-- than 25 points apart), tie (same average as another project in the top 3).
create or replace function public.fg_judging_results(p_fair uuid)
returns table (
  entry_id uuid, entry_number text, title text, category text, division text,
  students text, assigned int, submitted int, conflicts int,
  average numeric, low numeric, high numeric, place int, flags text[])
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.fg_require_fair_director(p_fair);
  return query
  with base as (
    select e.id, e.entry_number, e.title, c.name as category, e.division,
           (select string_agg(m.full_name, ', ' order by m.is_lead desc, m.full_name)
              from public.fair_entry_members m where m.entry_id = e.id) as students,
           (select count(*)::int from public.fair_judge_assignments a where a.entry_id = e.id) as assigned,
           (select count(*)::int from public.fair_scores s where s.entry_id = e.id
             and s.status = 'submitted' and not s.conflict) as submitted,
           (select count(*)::int from public.fair_scores s where s.entry_id = e.id
             and s.status = 'submitted' and s.conflict) as conflicts,
           (select round(avg(s.total), 2) from public.fair_scores s where s.entry_id = e.id
             and s.status = 'submitted' and not s.conflict) as average,
           (select min(s.total) from public.fair_scores s where s.entry_id = e.id
             and s.status = 'submitted' and not s.conflict) as low,
           (select max(s.total) from public.fair_scores s where s.entry_id = e.id
             and s.status = 'submitted' and not s.conflict) as high
    from public.fair_entries e
    left join public.fair_categories c on c.id = e.category_id
    where e.fair_id = p_fair and e.status = 'accepted'
  ), ranked as (
    select b.*,
           case when b.average is null then null
                else (rank() over (partition by b.category, b.division
                                   order by b.average desc nulls last))::int end as place,
           count(*) over (partition by b.category, b.division, b.average) as same_avg
    from base b
  )
  select r.id, r.entry_number, r.title, r.category, r.division, r.students,
         r.assigned, r.submitted, r.conflicts, r.average, r.low, r.high, r.place,
         array_remove(array[
           case when r.assigned = 0 then 'unassigned' end,
           case when r.assigned > 0 and r.submitted + r.conflicts < r.assigned then 'missing_scores' end,
           case when r.conflicts > 0 then 'conflict' end,
           case when r.submitted = 1 and r.assigned > 1 then 'single_score' end,
           case when r.high - r.low > 25 then 'wide_spread' end,
           case when r.average is not null and r.same_avg > 1 and r.place <= 3 then 'tie' end
         ], null)
  from ranked r
  order by r.category nulls last, r.division nulls last, r.place nulls last, r.entry_number;
end; $$;

-- One row per student, for the certificate mail merge. Places 1 to p_places
-- by category and division (ties share a place); everyone else is a participant.
create or replace function public.fg_judging_certificates(p_fair uuid, p_places int default 3)
returns table (student_name text, school text, project_title text, entry_number text,
               category text, division text, award text, fair_name text, fair_date date)
language plpgsql stable security definer set search_path = public as $$
declare f public.hosted_fairs;
begin
  perform public.fg_require_fair_director(p_fair);
  select * into f from public.hosted_fairs where id = p_fair;
  if f.judging_status not in ('closed','published') then
    raise exception 'Close judging before making certificates.' using errcode = '42501';
  end if;
  return query
  select m.full_name, m.school, r.title, r.entry_number, r.category, r.division,
         case when r.place = 1 then '1st Place'
              when r.place = 2 then '2nd Place'
              when r.place = 3 then '3rd Place'
              when r.place between 4 and p_places then r.place || 'th Place'
              else 'Participant' end,
         f.name, f.fair_date
  from public.fg_judging_results(p_fair) r
  join public.fair_entry_members m on m.entry_id = r.entry_id
  order by r.category nulls last, r.division nulls last, r.place nulls last, m.full_name;
end; $$;

-- Place within category and division, without the director check, for fg_my_entry_results only.
create or replace function public.fg_judging_results_internal(p_fair uuid)
returns table (entry_id uuid, place int)
language sql stable security definer set search_path = public as $$
  with avgs as (
    select e.id, c.name as category, e.division,
           (select avg(s.total) from public.fair_scores s where s.entry_id = e.id
             and s.status = 'submitted' and not s.conflict) as average
    from public.fair_entries e left join public.fair_categories c on c.id = e.category_id
    where e.fair_id = p_fair and e.status = 'accepted')
  select a.id, case when a.average is null then null
                    else (rank() over (partition by a.category, a.division order by a.average desc nulls last))::int end
  from avgs a;
$$;

-- For a student: their place and the judges' written feedback, once results are published.
-- Judges stay anonymous; individual scores are not shown.
create or replace function public.fg_my_entry_results()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'entry_id', e.id, 'title', e.title, 'fair', f.name,
    'place', (select r.place from public.fg_judging_results_internal(f.id) r where r.entry_id = e.id),
    'strengths', coalesce((select jsonb_agg(s.strength order by s.submitted_at) from public.fair_scores s
                           where s.entry_id = e.id and s.status = 'submitted' and not s.conflict and s.strength is not null), '[]'::jsonb),
    'next_steps', coalesce((select jsonb_agg(s.next_step order by s.submitted_at) from public.fair_scores s
                            where s.entry_id = e.id and s.status = 'submitted' and not s.conflict and s.next_step is not null), '[]'::jsonb))
    order by f.fair_date desc nulls last), '[]'::jsonb)
  from public.fair_entries e
  join public.hosted_fairs f on f.id = e.fair_id and f.judging_status = 'published'
  where e.status = 'accepted'
    and exists (select 1 from public.fair_entry_members m
                where m.entry_id = e.id and m.student_user_id = auth.uid());
$$;

-- ---------------------------------------------------------------------
-- 6. Grants and audit
-- ---------------------------------------------------------------------

revoke all on function
  public.fg_is_fair_judge(uuid), public.fg_require_fair_director(uuid),
  public.fg_score_total(uuid, jsonb), public.fg_seed_default_rubric(uuid),
  public.fg_judging_overview(uuid), public.fg_set_rubric(uuid, jsonb),
  public.fg_use_default_rubric(uuid), public.fg_add_fair_judge(uuid, text),
  public.fg_remove_fair_judge(uuid, uuid), public.fg_auto_assign_judges(uuid, smallint),
  public.fg_set_judge_assignment(uuid, uuid, boolean), public.fg_set_judging_status(uuid, text),
  public.fg_my_judging(), public.fg_save_score(uuid, jsonb, text, text, boolean, boolean),
  public.fg_judging_results(uuid), public.fg_judging_certificates(uuid, int),
  public.fg_my_entry_results(), public.fg_judging_results_internal(uuid)
  from public, anon, authenticated;

grant execute on function
  public.fg_judging_overview(uuid), public.fg_set_rubric(uuid, jsonb),
  public.fg_use_default_rubric(uuid), public.fg_add_fair_judge(uuid, text),
  public.fg_remove_fair_judge(uuid, uuid), public.fg_auto_assign_judges(uuid, smallint),
  public.fg_set_judge_assignment(uuid, uuid, boolean), public.fg_set_judging_status(uuid, text),
  public.fg_my_judging(), public.fg_save_score(uuid, jsonb, text, text, boolean, boolean),
  public.fg_judging_results(uuid), public.fg_judging_certificates(uuid, int),
  public.fg_my_entry_results()
  to authenticated;

-- Directors may also change judges_per_entry through the existing column grant.
grant update (judges_per_entry) on public.hosted_fairs to authenticated;

drop trigger if exists audit_fair_judges on public.fair_judges;
create trigger audit_fair_judges after insert or delete on public.fair_judges
  for each row execute function public.fg_audit_row('fair_id', 'user_id');

drop trigger if exists audit_fair_scores on public.fair_scores;
create trigger audit_fair_scores after update or delete on public.fair_scores
  for each row execute function public.fg_audit_row('entry_id', 'judge_user_id', 'status', 'total');

commit;
