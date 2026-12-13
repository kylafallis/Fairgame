-- 28: the public state fair list also returns the counties each fair serves,
-- so fair.html?state=OH can answer "which fair is mine?" from a county name.
-- Same rows as before (active, verified or stale); two more public columns,
-- both already shown on each fair's own page. Grants from migration 25 stay,
-- because create or replace keeps a function's privileges.

create or replace function public.fg_state_fairs_public(p_state char(2))
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(public.fg_pick(to_jsonb(f), array[
           'slug','name','short_name','level','city','county','counties_served',
           'event_start_date','event_end_date','judging_date','registration_deadline',
           'grade_min','grade_max','judges_needed','judging_format'])
         order by f.event_start_date nulls last, f.name), '[]')
  from public.fair_events f
  where f.state_code = upper(p_state) and f.active
    and f.verification_status in ('verified', 'stale');
$$;
