# Backups and restore

The Supabase free plan keeps no backups. `.github/workflows/backup.yml`
makes one every night at about 2 AM Eastern, encrypts it and puts it in a
private Cloudflare R2 bucket, keeping 30 days of copies. Until the setup
below is done, the nightly run skips itself with a warning.

The alternative is Supabase Pro ($25 a month), which includes 7 days of
daily backups. The two can run together.

## One-time setup (about 20 minutes)

### 1. Make the encryption key

On your computer, install age (`winget install FiloSottile.age`, or
`brew install age` on a Mac), then:

```
age-keygen -o fairgame-backup.key
```

It prints a line starting `Public key: age1...`.

- Put that `age1...` line in `tools/backup/recipients.txt` and commit it.
  A public key can only lock backups, never open them.
- Keep `fairgame-backup.key` somewhere safe that is **not** this
  repository: a password manager entry or two USB sticks. Without it, no
  backup can be opened, by anyone.

### 2. Make the R2 bucket

Cloudflare dashboard > R2 > Create bucket, named for example
`fairgame-backups`. Leave public access off.

R2 > Manage API tokens > Create API token: permission "Object Read &
Write", limited to that bucket. Note the Access Key ID, the Secret Access
Key, and your account ID (shown on the R2 overview page).

R2's free tier (10 GB) holds years of these backups.

### 3. Get the database address

Supabase dashboard > Connect > **Session pooler** (not "Direct
connection": GitHub's runners cannot reach the direct address). Copy the
URI and put the database password in it. It looks like
`postgresql://postgres.buzcxrbjutexiofetgvn:PASSWORD@aws-0-...pooler.supabase.com:5432/postgres`.

### 4. Add the GitHub secrets

GitHub > Settings > Secrets and variables > Actions > New repository
secret, five times:

| Name | Value |
|---|---|
| `SUPABASE_DB_URL` | the session pooler URI from step 3 |
| `R2_ACCOUNT_ID` | Cloudflare account ID |
| `R2_BUCKET` | `fairgame-backups` |
| `R2_ACCESS_KEY_ID` | from step 2 |
| `R2_SECRET_ACCESS_KEY` | from step 2 |

### 5. Run it once

Actions > Nightly backup > Run workflow. When it finishes, the bucket has
`db/fairgame-YYYY-MM-DD.tar.gz.age`.

## Opening a backup

Download the file from the R2 bucket, then:

```
age -d -i fairgame-backup.key fairgame-2027-01-15.tar.gz.age | tar -xz
```

You get:

- `roles.sql`: database roles
- `schema.sql`: tables, functions, policies
- `data.sql`: every row
- `storage-files.csv`: the files in Storage (names and sizes only; the
  files themselves are not in the backup)
- `taken-at.txt`: when it was made

## Restoring

Try a restore into a scratch project first, so the steps are known
before they are needed.

1. Create a new Supabase project (free plan is fine for a test). Copy its
   session pooler URI as in step 3.
2. Restore in this order:

   ```
   psql "$NEW_DB_URL" -f roles.sql
   psql "$NEW_DB_URL" -v ON_ERROR_STOP=1 -f schema.sql
   psql "$NEW_DB_URL" -v ON_ERROR_STOP=1 -c "set session_replication_role = replica" -f data.sql
   ```

   `session_replication_role = replica` stops triggers firing while rows
   go back in. The roles file runs without stopping on errors because a
   new project already has most of Supabase's own roles; "already exists"
   messages there are expected.
3. Check a few counts against the live site (judges, fair_events,
   portal_requests).

To recover from a mistake in the live project, restore into a scratch
project, then copy back only the rows you need. Restoring over the live
database replaces everything changed since the backup.

To move the live site to a restored project, change `SB_URL` and the
public key in `portal-shared.js`, `script.js` and the other files that
contain `buzcxrbjutexiofetgvn`, redeploy the edge functions with the new
project ref, and set their secrets again.
