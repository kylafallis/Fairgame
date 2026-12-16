# How FairGame is put together

A map for whoever works on this next: what runs where, which file does what,
and where to look when something breaks.

## The short version

- **Website:** plain HTML pages and plain JavaScript. No build step, no
  framework, no npm install. Every `.html` file at the top level is a page;
  every `.js` file at the top level is loaded by one or more pages with a
  `<script src="/...">` tag. GitHub Pages serves it at fairgameinitiative.org.
- **Database and logins:** Supabase project `buzcxrbjutexiofetgvn`
  (Postgres + Supabase Auth). The browser talks to it with the public anon
  key. What each person may read or change is enforced in the database by
  row-level security policies, guard triggers and `fg_*` functions, never by
  the page.
- **Email:** Supabase Edge Functions (Deno) in `supabase/functions/`, sending
  through Resend.
- **Analytics:** Umami (`umami-redact.js` strips personal details from URLs
  before they are counted).

## Two families of pages

| Family | Pages | Shared script | Supabase client |
|---|---|---|---|
| Public site | index, volunteer, judgemap, fair, templates, guides, privacy, terms, ... | `script.js` | `sb`, made once at the top of `script.js` |
| Portals (signed in) | portal-*, fair-judging, judge-score, mentorlog, accept-invite | `portal-shared.js` (always loaded first) | `sb`, made once at the top of `portal-shared.js`, plus `currentUser` and `currentRole` |
| Sign-in | login | `login.js` (its own client) | `sb` in `login.js` |

`portal-shared.js` also gives every portal script:

- `esc(text)` / `fgEsc(text)`: escape anything a person typed before it goes
  into the page with `innerHTML`. Use these; do not write a new one.
- `fgJsArg(text)`: for the rare value placed inside `onclick="..."`.
- `requireAuth(role, callback)`: sends the visitor to sign in, or to their
  own portal, unless they have the role.
- `fgRows(result)`, `fgToast(...)`, `fgEmpty(...)`, `showMsg(...)` and the
  file upload helpers.

Pages that are not portals and still use the database on their own
(`consent.html`, `unsubscribe.html`, inline code in `fair.html` and
`templates.html`) create their own client inline. The anon key in them is
public by design; the service key must never appear in this repository.

## Which script talks to which tables

Browser-only tools (practice, approvals, data-log, sources, board-planner,
class-tracker, club-meetings, fair-day, score-tally, judge-hours,
judge-calibrate, judge-notes, mentor-planner, outreach, plan-engine) keep
their data in the person's own browser (`localStorage`) and do not touch
Supabase.

| Script | Tables | Database functions (RPC) | Edge functions |
|---|---|---|---|
| script.js | email_subscribers, events, fairs, judge_requests, judges, portal_requests, resource_downloads, stats | fg_judge_email_exists | judge-confirmation |
| login.js | portal_requests, school_email_domains, user_roles | fg_claim_*_role, fg_judge_status, fg_my_request_status, fg_self_provision_role | |
| portal-shared.js | events, portal_requests, user_roles | fg_claim_*_role, fg_create_invite, fg_judge_status, fg_my_request_status, fg_self_provision_role | create-invite |
| portal-admin.js, admin-queue.js | most tables (admin only) | invites, approvals, revoke | send-approval |
| portal-teacher.js | documents, fairs, judge_requests, judges, students | | |
| portal-teacher-entries.js | | fg_teacher_fair_entries, fg_decide_entry | |
| portal-student.js | community_posts, messages, student_projects | fg_create_student_request, fg_link_own_mentorships | |
| portal-fair-entry.js | | fg_fair_by_code, fg_register_entry, fg_my_fair_entries, fg_update_my_entry, ... | |
| portal-ambassador.js | documents, messages, students | | |
| portal-judge.js | judge_requests, judges | fg_my_referral_count | |
| judge-score.js | | fg_my_judging, fg_save_score | |
| fair-judging.js | | fg_judging_results, fg_judging_certificates | |
| portal-mentor.js, mentor-thread.js | mentorships, mentorship_sessions, mentor_messages, mentor_attestations | fg_attest_conduct_policy | |
| mentorlog.js | mentorships, mentorship_sessions, guardian_consents, portal_requests, user_roles | fg_create_mentorship, fg_activate_mentorship, fg_record_background_check, ... | |
| portal-director.js | hosted_fairs, fair_categories | fg_create_hosted_fair, fg_fair_entries, fg_decide_entry, fg_add_fair_director, fg_isef_categories | |
| portal-state.js, state-season.js | | fg_my_scope, fg_state_overview, fg_save_fair, fg_save_region, ... | |
| judgemap.js | judges_public, judge_requests | | judge-request-notify |
| teacher-onboarding.js | teacher_onboarding_profiles | | |
| impactreport.js | counts from several tables (admin view) | fg_is_admin | |

Regenerate this table with a quick search:
`grep -o "\.from('[a-z_]*')\|\.rpc('[a-z_]*'" -r *.js | sort | uniq`.

## Database changes (migrations)

`supabase/migrations/` holds every change to the live database, numbered in
the order they were applied. They are applied by hand in the Supabase SQL
editor (or `supabase db push`); nothing applies them automatically.

- **Gaps are on purpose:** there is no 17 (never used) and 28 is reserved for
  the under-13 parent consent work. 27b was added after 27.
- **Rules every migration follows:** safe to run twice (`create or replace`,
  `drop ... if exists`), a comment at the top saying what changes and how to
  undo it, and `set search_path` on every function.
- **Who may write what** lives in three places, so check all three when a
  save is refused or allowed when it should not be:
  1. policies (`select * from pg_policies where tablename = '...'`),
  2. BEFORE triggers named `*_guard` that reset fields a person may not set
     (`judges_guard`, `portal_requests_guard`, `judge_requests_guard`,
     `messages_guard`; the last two arrive with migration 33),
  3. `fg_form_throttle` limits on the public forms (migration 27b).
- **Audit log:** `fg_audit_row` (migration 26) records changes to roles,
  approvals, judges' status and background checks.

Live-database differences from this folder, as of December 16, 2026: the
live database has migration `32_judge_request_emails` and the edge functions
`send-outreach` and `judge-request-reply`, which are on other branches that
are not merged yet. `quick-api`, `super-action` and `send-test-kyla` are
retired stubs that are still deployed and can be deleted.

`supabase/diagnose.sql` and `supabase/verify.sql` are read-only checks to run
in the SQL editor. `supabase/seed/` holds one-off data loads.

## Edge functions

| Function | Who calls it | Checks |
|---|---|---|
| create-invite | portal-shared.js (directors, admins) | signed-in user, role checked in the database |
| send-approval | portal-admin.js | caller must be an admin |
| judge-confirmation | script.js after a judge signs up | only emails an application made in the last 15 minutes |
| judge-request-notify | judgemap.js after a judge request | per-request caps, service role inside |

Secrets (Resend key, service role key) live only in Supabase's function
secrets, never in this repository.

## Debugging

- **A save fails or silently does nothing:** open the browser console. A
  Supabase error names the policy or the guard's message. Then check the three
  places under "Who may write what" above. A guard trigger changes values
  without an error, so a saved value that "comes back different" is usually a
  guard.
- **A page shows nothing for a signed-in user:** check `user_roles` for that
  user, then the table's select policy. Most portal reads go through
  `fgRows(...)`, which turns an error into an empty list and logs it.
- **"Too many submissions":** the form limits in `fg_form_throttle` (27b).
  Admins and the service role are never limited.
- **An email did not arrive:** Supabase dashboard, Edge Functions, the
  function's Logs. `judge-confirmation` answers a GET with whether its Resend
  key and domain are ready.
- **A script error breaks a whole page:** every portal page loads
  `portal-shared.js` first. A file that declares a top-level `const` or `let`
  with a name another file on the same page also declares stops with
  "Identifier has already been declared". Keep page scripts inside
  `(function () { ... })();` or use names unique to the file.
- **Check every script parses:** `for f in *.js; do node --check "$f"; done`.

## Other folders

- `docs/`: state director guide, research briefs, this file and the security
  reviews.
- `scripts/build_county_shapes.js`: rebuilds the county map shapes.
- `.well-known/security.txt`: where to report a security problem.
