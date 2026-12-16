# Security review, December 2026 (round 3)

What was checked, what was found, and what this branch changes. Rounds 1
and 2 (migrations 25, 26, 27b, 31, CSP, escaping, admin two-step sign-in)
are already live and are not repeated here.

## How it was checked

Only safe, read-only checks. Nothing was sent to the live site and no user
rows were read or changed.

- Code review of every page script, the edge functions and all migrations.
- Read-only queries of the live database's settings: policies, grants,
  triggers, function definitions, Supabase's security advisor, and row
  counts (never row contents).
- Secrets search of the repository and its git history.
- Migration 33 was applied twice to a throwaway local Postgres with the same
  tables, then tested as an anonymous visitor, a judge, a student and an
  admin. Every test passed.

## Findings, highest risk first

| # | Risk | What | Fixed here? |
|---|------|------|-------------|
| 1 | Medium-high | A judge could mark their own **background check as cleared**, at sign-up or later from the judge portal. The admin list then showed "BG ✓". | Yes, migration 33 part 1 |
| 2 | Medium | **Judge requests** could be forged: anyone could save one already marked "accepted" (it showed in that teacher's portal as a confirmed judge), skip the notification emails, or set any judge name and address. A judge could also rewrite any field of a request sent to them. | Yes, part 2 |
| 3 | Medium | **Portal messages**: any signed-in user could send a message to every user of a role (for example every teacher) labelled as coming from "admin", and a recipient could rewrite a message they received. | Yes, part 3 |
| 4 | Medium-low | **Form limits could be skipped** by sending rows with a past date, so a script could flood the sign-up and contact forms. | Yes, part 6 |
| 5 | Low | Role-claim functions did not check that the email was confirmed. Supabase already blocks sign-in before confirmation (21 unconfirmed accounts, none has signed in), so this is a second lock. | Yes, part 4 (except `fg_accept_invite`, see below) |
| 6 | Low | The judge-confirmation function's public health check listed the domains on the Resend account. | Yes, edge function change |
| 7 | Low | `fg_isef_categories` had no fixed search_path (advisor warning). | Yes, part 5 |
| 8 | Low | Backend files (SQL, docs, seed data) are probably served on the public site, since GitHub Pages publishes the whole repository. Not verified from here. | No. The CI and publish work publishes only the site files and fixes this. |
| 9 | Low | The judge sign-up's duplicate check tells anyone whether an email is already a judge. | No. Turnstile on the forms is the better fix. |
| 10 | Low | The page security policy (CSP) still allows inline scripts and lists a dead host (api.emailjs.com). | No. The CI branch owns those lines; remove the host there. |
| 11 | Info | Leaked-password protection is off (needs the Supabase Pro plan). Three retired edge functions (`quick-api`, `super-action`, `send-test-kyla`) are still deployed. Production has migration 32 and two functions (`send-outreach`, `judge-request-reply`) that are not on main yet. | Owner decisions |

Not a problem, checked and fine: no secret keys in the repository or its
history (only the public anon key); every table has row-level security; every
security-definer function has a fixed search_path; file storage limits from
migration 31; no open redirects; the four RPC-only judging tables with no
policies are intended; the `judges_public` view shows no emails.

## Applying it

1. Review `supabase/migrations/33_guard_user_writes.sql`. It is **not
   applied** to the live database.
2. Apply it in the Supabase SQL editor (or `supabase db push`). It is safe to
   run more than once and does not touch any existing rows.
3. Deploy the changed `judge-confirmation` function.
4. Quick check afterwards: send a judge request from the judge map, accept it
   from the judge portal, and send a help message from the student portal.

## Left for later

- `fg_accept_invite` should get the same confirmed-email check. It was left
  alone because the parent-consent work (migration 28) is rewriting it.
- A teacher can still type any school email as the requester, so a request
  can appear in someone else's teacher portal as a pending request. It can no
  longer appear as accepted. Tying the requester to the login would need a
  change to the teacher portal form.
