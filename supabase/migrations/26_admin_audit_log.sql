-- 26: Admin audit log.
-- Records who changed roles, admin grants, invites, request approvals,
-- mentorship status and judge admin fields. Admins can read it; nobody
-- can write to it directly, only the triggers below.

create table if not exists public.admin_audit_log (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  actor_id    uuid,
  actor_email text,
  actor_role  text,          -- database role: authenticated, service_role, postgres ...
  table_name  text not null,
  action      text not null, -- INSERT, UPDATE, DELETE
  row_key     text,
  changes     jsonb not null default '{}'::jsonb
);
create index if not exists admin_audit_log_at_idx on public.admin_audit_log (at desc);
create index if not exists admin_audit_log_row_idx on public.admin_audit_log (table_name, row_key);

alter table public.admin_audit_log enable row level security;
revoke all on public.admin_audit_log from public, anon, authenticated;
grant select on public.admin_audit_log to authenticated;
drop policy if exists admin_audit_log_admin_read on public.admin_audit_log;
create policy admin_audit_log_admin_read on public.admin_audit_log
  for select to authenticated using (public.fg_is_admin());

-- Trigger arguments: 1 = key column, 2.. = columns to watch (none = all).
-- Secret columns are never copied into the log.
create or replace function public.fg_audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) else '{}'::jsonb end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) else '{}'::jsonb end;
  watch text[] := case when tg_nargs > 1 then tg_argv[1:tg_nargs-1] else null end;
  secret text[] := array['token_hash','unsubscribe_token'];
  k text; diff jsonb := '{}'::jsonb; claims jsonb;
begin
  for k in select jsonb_object_keys(o || n) loop
    continue when k = any(secret);
    continue when watch is not null and not (k = any(watch));
    if (o -> k) is distinct from (n -> k) then
      diff := diff || jsonb_build_object(k, jsonb_build_object('old', o -> k, 'new', n -> k));
    end if;
  end loop;
  if tg_op = 'UPDATE' and diff = '{}'::jsonb then
    return new;  -- nothing watched changed
  end if;
  begin claims := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  exception when others then claims := null; end;
  insert into public.admin_audit_log (actor_id, actor_email, actor_role, table_name, action, row_key, changes)
  values (
    nullif(claims ->> 'sub', '')::uuid,
    claims ->> 'email',
    coalesce(claims ->> 'role', current_user),
    tg_table_name, tg_op,
    coalesce(n ->> tg_argv[0], o ->> tg_argv[0]),
    diff);
  return coalesce(new, old);
end; $$;
revoke all on function public.fg_audit_row() from public, anon, authenticated;

drop trigger if exists audit_user_roles on public.user_roles;
create trigger audit_user_roles after insert or update or delete on public.user_roles
  for each row execute function public.fg_audit_row('user_id');

drop trigger if exists audit_admin_grants on public.admin_grants;
create trigger audit_admin_grants after insert or update or delete on public.admin_grants
  for each row execute function public.fg_audit_row('email');

drop trigger if exists audit_role_invites on public.role_invites;
create trigger audit_role_invites after insert or update or delete on public.role_invites
  for each row execute function public.fg_audit_row('id', 'role', 'email', 'state_code', 'region_id', 'expires_at', 'accepted_at', 'accepted_by', 'revoked_at', 'revoked_by');

drop trigger if exists audit_portal_requests on public.portal_requests;
create trigger audit_portal_requests after update or delete on public.portal_requests
  for each row execute function public.fg_audit_row('id', 'status', 'type', 'email');

drop trigger if exists audit_mentorships on public.mentorships;
create trigger audit_mentorships after insert or update or delete on public.mentorships
  for each row execute function public.fg_audit_row('id', 'status', 'student_email', 'mentor_email', 'student_user_id', 'mentor_user_id', 'matched_by', 'closed_at', 'closed_reason');

drop trigger if exists audit_judges on public.judges;
create trigger audit_judges after update or delete on public.judges
  for each row execute function public.fg_audit_row('id', 'status', 'admin_deactivated', 'profile_status', 'profile_reviewed_by', 'background_check_status', 'background_check_date', 'email');
