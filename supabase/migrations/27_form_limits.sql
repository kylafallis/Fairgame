-- 27_form_limits.sql
-- Limits on the public forms, so a script can't flood the database or
-- stuff huge values into fields that admins then open.
--
-- 1. Length limits on every column a visitor can write without signing in.
--    Every limit is several times the longest real value on 2026-12-13.
-- 2. A throttle trigger on each public table: a cap on how many rows the
--    whole site can take in a short window, and for forms with an email,
--    how many times one address can submit. Admins and server-side jobs
--    (service_role) are not limited.
--
-- Rejected rows raise "Too many submissions. Please try again later." or a
-- check-constraint error; nothing already saved is changed.

-- ── 1. Length limits ───────────────────────────────────────────────
alter table public.judges
  add constraint judges_len_chk check (
        coalesce(length(name),0)            <= 200
    and coalesce(length(email),0)           <= 320
    and coalesce(length(work_email),0)      <= 320
    and coalesce(length(org),0)             <= 300
    and coalesce(length(city),0)            <= 200
    and coalesce(length(county),0)          <= 200
    and coalesce(length(postal_code),0)     <= 20
    and coalesce(length(available_level),0) <= 100
    and coalesce(length(travel_range),0)    <= 100
    and coalesce(length(notes),0)           <= 5000
    and coalesce(length(linkedin),0)        <= 500
    and coalesce(length(heard_about),0)     <= 500
    and coalesce(length(referred_by),0)     <= 300
    and coalesce(length(signup_source),0)   <= 100
    and coalesce(cardinality(expertise),0)  <= 40
    and coalesce(length(array_to_string(expertise, ',')),0) <= 2000
  );

alter table public.portal_requests
  add constraint portal_requests_len_chk check (
        coalesce(length(name),0)   <= 200
    and coalesce(length(email),0)  <= 320
    and coalesce(length(school),0) <= 300
    and coalesce(length(type),0)   <= 50
    and coalesce(length(notes),0)  <= 5000
    and coalesce(pg_column_size(data),0) <= 20000
  );

alter table public.email_subscribers
  add constraint email_subscribers_len_chk check (
        coalesce(length(email),0)  <= 320
    and coalesce(length(role),0)   <= 50
    and coalesce(length(source),0) <= 100
  );

alter table public.events
  add constraint events_len_chk check (
        coalesce(length(event),0)      <= 100
    and coalesce(length(page),0)       <= 500
    and coalesce(length(user_email),0) <= 320
    and coalesce(pg_column_size(data),0) <= 4000
  );

alter table public.judge_requests
  add constraint judge_requests_len_chk check (
        coalesce(length(judge_name),0)    <= 200
    and coalesce(length(judge_email),0)   <= 320
    and coalesce(length(teacher_name),0)  <= 200
    and coalesce(length(teacher_email),0) <= 320
    and coalesce(length(school),0)        <= 300
    and coalesce(length(message),0)       <= 5000
  );

alter table public.resource_downloads
  add constraint resource_downloads_len_chk check (
        coalesce(length(resource),0)   <= 300
    and coalesce(length(user_type),0)  <= 50
    and coalesce(length(user_email),0) <= 320
    and coalesce(length(page),0)       <= 500
    and coalesce(length(path),0)       <= 500
  );

-- ── 2. Throttle ────────────────────────────────────────────────────
-- Arguments: time column, site-wide window, site-wide max,
--            email column ('' for none), per-email window, per-email max.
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

revoke all on function public.fg_form_throttle() from public, anon, authenticated;

-- Busiest real traffic so far: 23 analytics events in one minute, 3
-- downloads in one minute, 3 judge sign-ups from one address in total,
-- 2 portal requests from one address in a day.
create trigger fg_throttle before insert on public.judges
  for each row execute function public.fg_form_throttle('created_at', '10 minutes', '60', 'email', '1 day', '5');
create trigger fg_throttle before insert on public.portal_requests
  for each row execute function public.fg_form_throttle('created_at', '10 minutes', '60', 'email', '1 day', '10');
create trigger fg_throttle before insert on public.email_subscribers
  for each row execute function public.fg_form_throttle('created_at', '10 minutes', '60', '', '1 day', '0');
create trigger fg_throttle before insert on public.curriculum_feedback
  for each row execute function public.fg_form_throttle('created_at', '10 minutes', '30', 'email', '1 hour', '5');
create trigger fg_throttle before insert on public.judge_requests
  for each row execute function public.fg_form_throttle('created_at', '10 minutes', '60', 'teacher_email', '1 day', '25');
create trigger fg_throttle before insert on public.events
  for each row execute function public.fg_form_throttle('ts', '1 minute', '300', '', '1 day', '0');
create trigger fg_throttle before insert on public.resource_downloads
  for each row execute function public.fg_form_throttle('ts', '1 minute', '120', '', '1 day', '0');

-- Keep the counts cheap as the tables grow.
create index if not exists events_ts_idx              on public.events (ts);
create index if not exists resource_downloads_ts_idx  on public.resource_downloads (ts);
create index if not exists portal_requests_created_idx on public.portal_requests (created_at);
create index if not exists judges_created_idx         on public.judges (created_at);
