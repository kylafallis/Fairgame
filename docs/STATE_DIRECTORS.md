# State directors and regional coordinators

A **state director** looks after one state. A **regional coordinator** looks
after one region (a group of counties) inside a state. Both use
`/portal-state.html`, which shows the state's fairs, its volunteer judges
(without contact details), its regions, its team, and a list of things that
look wrong.

## Setting it up (once)

1. **Run migration 18** (`supabase/migrations/18_state_directors.sql`) in the
   Supabase SQL editor. It adds the two roles, regions, invitations, and the
   functions the state page calls.
2. **Run migration 19** (`supabase/migrations/19_judge_counties.sql`). It is
   large because it carries the ZIP-to-county list; paste the whole file and
   run it. The last thing it prints is how many judges in each state still
   have no county.
3. **Deploy the invite email function**. It is optional; without it you copy
   each link and send it yourself:
   ```bash
   supabase functions deploy create-invite
   ```
   It uses the `RESEND_API_KEY` the judge emails already use.
4. **Allow the accept page as a sign-in redirect.** In Supabase, go to
   Authentication → URL Configuration → Redirect URLs and make sure
   `https://fairgameinitiative.org/**` (or
   `https://fairgameinitiative.org/accept-invite.html`) is listed. Without it,
   "Continue with Google" lands on the home page. The emailed 6-digit code
   still works either way.

5. **Run migration 20** (`supabase/migrations/20_fair_pages.sql`). It adds
   the public fair pages and fair editing, and **marks every current fair
   "not verified"** (once; running it again does not repeat that). Fairs
   then stay off the public site until a state director checks each one
   and presses "Save and mark verified". The old status is kept, and the
   undo is at the bottom of the file.

6. **Run migration 21** (`supabase/migrations/21_schools_clubs_onboarding.sql`)
   and **redeploy the invite function** (`supabase functions deploy
   create-invite`). It adds schools and student clubs, grade rules
   (NEOSEF), the club leader age and parent-permission checks, and the
   onboarding quiz. Nothing existing is changed or removed.

7. **Run migration 22** (`supabase/migrations/22_judge_links_and_outreach.sql`)
   and **deploy the outreach function** (`supabase functions deploy
   send-outreach`). It adds each director's judge sign-up link and the
   Email & Outreach tab. Optionally add FairGame's mailing address so it
   is printed at the bottom of every outreach email:
   `insert into fg_settings (key, value) values ('org_postal_address', '...')`.

Migration `17_homepage_stats.sql` is on the `claude/charming-gates-c3tnmq`
branch and does not interact with 18 or 19, so the order between them does
not matter.

## Checking a state before inviting anyone

Admin portal → **States & Directors** → pick a state → **Open state view**.
This opens `/portal-state.html?state=OH`, which is exactly what the Ohio
director will see. The "View as" menu at the top also shows what one
region's coordinator would see. Changes you make there, such as drawing
regions, are real.

## Sending a state director their link

Admin portal → **States & Directors** → **Invite a state director**. Enter
their name, email and state, then press **Create invitation**.

- The link is shown **once**. Copy it. The database keeps only a fingerprint
  of it, so it cannot be looked up later.
- If email is set up, it is also emailed to them.
- It works once, only for that email address, and expires after 14 days.
- Wrong person, or lost link? Press **Withdraw** in the same section and
  create a new one. Creating a new invitation for the same person withdraws
  the old one automatically.

When they open it, they sign in with Google or an emailed code (an account
is created if they do not have one), and land on their state page. From
there they draw regions and invite coordinators the same way.

## Fair pages

Every fair has a public page at `/fair.html?f=<slug>`, and each state has a
list at `/fair.html?state=OH`. Only verified fairs show to the public. A
signed-in director (or admin) also sees their unverified fairs, marked as a
preview, with a link back to the editor.

Directors manage their fairs from **Fairs** in the state portal: click a
fair to edit dates, venue, registration, judging needs, an "About" paragraph
and links, then **Save** (stays as it is) or **Save and mark verified**
(goes public). **+ Add a fair** creates a new one; **Remove fair** takes one
down without deleting its record. Coordinators can open fairs but not edit.

Every item in **Things to check** is clickable: fair items open that fair's
editor, judge items jump to the judge, region items open the region.

## Regional fair directors

The database role is still called `regional_coordinator`; everywhere people
see it, it is now **regional fair director**. Invite one from the state
page (Team & Invitations) or from the admin portal (States & Directors →
Invite a regional fair director: pick the state, then the region).

## Schools and student clubs

**Schools & Clubs** in the state portal is a map (OpenStreetMap) plus a
list. Regional fair directors can add and invite schools in their own
region only; state directors anywhere in their state; admins anywhere.

1. **+ Add a school** or **+ Add a student club**.
2. Type the address and press **Find**, or click the map to drop the pin
   (drag it to fine-tune). The address, city, ZIP and county fill in.
3. Enter the name, grades, fair status and contact email (for a club, the
   student leader's email), then **Save and send invitation**.

The link goes to the contact email, works once, only for that address, and
lasts 30 days.

- **A school contact** confirms they are 18+ and connected to the school,
  agrees to the terms, and gets a teacher account straight away (no
  approval queue; the invitation is the approval).
- **A student club leader** enters their date of birth. Under 13 cannot
  accept. The database checks the age and keeps only "13-17" or "18+", not
  the birthday. They agree to the terms, privacy policy and club leader
  code of conduct, and confirm the school knows about the club. If they
  are under 18, their parent or guardian gets a permission form
  (`/guardian-permission`); the account opens only when the parent signs,
  and closes if the parent withdraws. Every agreement is recorded in
  `invite_attestations`.

### Grade rules (NEOSEF)

`fair_grade_rules` holds fairs that only take certain grades. NEOSEF
(grades 7-12; Cuyahoga, Geauga, Lake, Lorain, Medina, Portage and Summit
counties) is seeded. A school pinned in one of those counties shows the
warning in the editor, gets it in the invitation email and on the accept
page ("notified" appears next to it in the list), and students and
teachers there see it in their plan. To add another fair's rule, insert
a row in `fair_grade_rules`. Check the NEOSEF counties against neosef.org
each season.

## Onboarding quiz

New teachers, students and club leaders go to `/onboarding` once after
signing in (accounts under 30 days old; there is a "Skip for now"). They
pick everything they are struggling with, and get a dated plan where each
step links to the matching FairGame templates. The plan lives on a new
**My Plan** tab in their portal. Admin → States & Directors → *Onboarding:
what people are struggling with* counts the answers.

## Judge sign-up links

Every state director and regional fair director has their own link, shown
on the Judges tab and the Email & Outreach tab:
`/volunteer?src=dir-xxxxxxxx#judge`. It is the normal volunteer form; the
code is saved in `judges.signup_source`, so the page can count how many
judges signed up through each person's link. The form greets those judges
with the director's region.

## Email & Outreach

Two rows of tabs: **who** (judges, teachers & schools, student club
leaders, regional fair directors (state directors only), everyone) and
**what** (recruiting, fair date & registration, update, reminder, thank
you, other). Each combination drafts a full email from
`outreach-templates.js`, filled with the director's name, area, chosen
fair and judge link. Every word can be edited. Then:

- **Copy** (email, subject or body) or **Open in my email app**, or
- **Send me a test**, then **Send to N people**. Each person gets their
  own copy with their first name, and replies go to the director.

Sending rules (in `send-outreach`): judges' addresses are looked up on the
server and never reach the director's browser; at most 500 people per send
and 10 sends per director per day; anyone who unsubscribed is skipped;
every email ends with a one-click unsubscribe link (`/unsubscribe`); every
send is logged with its full text in `outreach_sends` (admins can read all
of them, and directors see their own under "Sent from here"). The page
will not send while anything in [square brackets] is unfilled. No em dashes
or en dashes ever go out: the templates have none, and anything typed is
cleaned on copy and on send.

## Preview accounts

Shows the teacher, student, student club leader and judge portals, and the
teacher and student onboarding quizzes, in demo mode inside the page, so
directors can see exactly what the people they invite will see.

## Regions map

The Regions tab shows the state's real county map (US Census boundaries,
built by `scripts/build_county_shapes.js` into `data/geo/county-shapes/`).
Hovering outlines a county; clicking adds it to the region being edited
(green) or takes it out. Other regions are tinted and cannot be clicked
until the county is taken out of them. "Pick from a list instead" does the
same thing with checkboxes.

## Things to know

- One account holds one role. Accepting an invitation on an account that is
  already a judge, teacher, and so on replaces that role; the accept page
  warns them first. Admins cannot accept; they already see every state.
- Directors and coordinators never see judges' email, phone, notes or
  background checks. To reach a judge they go through the FairGame team.
- Removing someone (Team & Invitations → Remove) sets their account to
  inactive. It does not delete it.
- Judge counties come from the 2000 Census ZIP list. ZIPs created after 2000
  fall back to the nearest known ZIP within 25 miles, which needs
  `us_zip_centroids` loaded (see migration 14). Anything left shows on the
  state page as "has no county".
- Connecticut uses its old eight counties in the region picker.
