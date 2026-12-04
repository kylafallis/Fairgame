-- 22: one fair contact per state, named in the judge emails.
--
-- judge-confirmation and send-approval look up the judge's state here and
-- add a short paragraph: who runs the fair in their state, how to reach
-- them, or that they can simply stay in the FairGame database. States
-- with no row get a line saying FairGame will connect them instead.
--
-- Edit rows here (or in the Supabase table editor); the emails pick up
-- changes immediately. Set active = false to stop naming someone.

create table if not exists public.state_fair_contacts (
  state_code   char(2) primary key references public.us_states(code),
  contact_name text not null,
  title        text,
  fair_name    text not null,
  email        text,
  source       text,                       -- where the contact came from
  active       boolean not null default true,
  updated_at   timestamptz not null default now()
);

comment on table public.state_fair_contacts is
  'The fair director or contact named for each state in judge emails. Read by the judge-confirmation and send-approval Edge Functions.';

alter table public.state_fair_contacts enable row level security;

drop policy if exists "state_fair_contacts_admin_all" on public.state_fair_contacts;
create policy "state_fair_contacts_admin_all"
  on public.state_fair_contacts for all to authenticated
  using (public.fg_is_admin()) with check (public.fg_is_admin());

grant select, insert, update, delete on table public.state_fair_contacts to authenticated;
revoke all on table public.state_fair_contacts from anon;

-- Contacts confirmed from FairGame's own correspondence and records.
insert into public.state_fair_contacts (state_code, contact_name, title, fair_name, email, source) values
  ('AR', 'Kyle Hurley', 'Director', 'Arkansas State Science and Engineering Fair', 'khurley@uca.edu',
   'His email signature, Oct 2026 thread with FairGame'),
  ('NC', 'Dr. Thomas J. Williams', 'Fair Director', 'North Carolina Science and Engineering Fair', 'director@ncsciencefair.org',
   'FairGame state director account and Nov 2026 correspondence'),
  ('NM', 'Ann Hatch', null, 'New Mexico State Science Fair', 'Ann.Hatch@nmt.edu',
   'FairGame Notion outreach notes, Nov 2026'),
  ('OH', 'The Ohio Academy of Science', null, 'Ohio State Science Day', 'info@ohiosci.org',
   'fair_contacts row, verified from ohiosci.org')
on conflict (state_code) do nothing;
