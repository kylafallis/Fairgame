-- 24: close two holes found in the Dec 12 2026 security review.
--
-- 1. judges_public is a security-definer view over judges and is
--    auto-updatable, so the INSERT/UPDATE/DELETE grants that Supabase
--    gives anon/authenticated by default let anyone holding the public
--    site key edit or delete active judges' listings, bypassing RLS.
--    The view is read-only by intent: the judge map only selects from it.
revoke insert, update, delete, truncate, references, trigger
  on public.judges_public from anon, authenticated;
revoke insert, update, delete, truncate, references, trigger
  on public.v_judge_review_queue from anon, authenticated;

-- 2. portal_requests let a visitor insert a row already marked
--    status = 'active'. fg_claim_mentor_role then granted the mentor role
--    to whoever signed up with that address, skipping admin review.
--    Visitors and signed-in non-admins may only file a request; the
--    status is decided by an admin.
create or replace function public.fg_portal_requests_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  -- Admins, and the database's own security-definer functions, decide.
  if current_user not in ('anon', 'authenticated') or public.fg_is_admin() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.status is null or new.status not in ('pending', 'interest') then
      new.status := 'pending';
    end if;
    return new;
  end if;

  -- No non-admin UPDATE policy exists today; this keeps a future one
  -- from being able to approve itself.
  new.status := old.status;
  new.type   := old.type;
  new.email  := old.email;
  return new;
end;
$$;

drop trigger if exists portal_requests_guard on public.portal_requests;
create trigger portal_requests_guard
  before insert or update on public.portal_requests
  for each row execute function public.fg_portal_requests_guard();

revoke all on function public.fg_portal_requests_guard() from public, anon, authenticated;
