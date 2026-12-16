# send-outreach

Sends an email a state director or regional fair director wrote on the
Email & Outreach tab of `/portal-state` to the people FairGame has for
their area: judges, school contacts, student club leaders, or (for a state
director) their regional fair directors.

Needs migrations 21 and 22. Uses `RESEND_API_KEY` (already set for the
judge emails) and the built-in `SUPABASE_SERVICE_ROLE_KEY`.

```bash
supabase functions deploy send-outreach
```

Deploy it **without** `--no-verify-jwt`.

Optional:

```bash
supabase secrets set OUTREACH_FROM_EMAIL="FairGame Initiative <team@fairgameinitiative.org>"
```

## How it protects people

- Checks who is asking with their own token (`fg_outreach_counts`), then
  reads recipients with the service key (`fg_outreach_recipients`, which no
  browser can call). Judges' addresses never reach the director.
- One copy per person; nobody sees anyone else's address. Replies go to
  the director.
- At most 500 people per send and 10 sends per director per day.
- Skips everyone on `email_suppressions`; every email has a one-click
  unsubscribe link to `/unsubscribe?t=…`.
- Logs the full text and recipient list in `outreach_sends` and
  `outreach_recipients`.

Until it is deployed, the page still drafts emails for copying and says
that sending is not switched on yet.
