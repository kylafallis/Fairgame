# Site checks

Run on every pull request by `.github/workflows/checks.yml`. To run them
on your own computer (Node 20 or later):

```
cd tools/ci
npm ci
npx playwright install chromium
bash build-site.sh ../../_site          # what Pages publishes
node check-static.mjs ../../_site       # CSP tag, integrity hashes, internal links
npx html-validate --config .htmlvalidate.json "../../_site/*.html"
node smoke.mjs ../../_site              # opens every page in Chromium, runs axe
```

- **build-site.sh** decides what is public. A new top-level folder the
  site needs goes in `PUBLIC_DIRS`, or it will not be published.
- **a11y-baseline.json** lists the accessibility problems and console
  errors the site already had when these checks were added, so only new
  ones fail. Each console entry has its reason. When you fix one, remove
  it; `node smoke.mjs ../../_site --update-baseline` rewrites the
  accessibility part.
- The browser check loads pages against the live Supabase project with
  the public key, so it only reads.
