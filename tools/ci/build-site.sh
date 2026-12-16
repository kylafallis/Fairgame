#!/usr/bin/env bash
# Copies only the public website into _site/, which is what GitHub Pages
# publishes. Everything else in the repository (docs, website-upload,
# supabase, scripts, tools, Documents) stays out of the live site.
#
# To publish a new top-level folder, add it to PUBLIC_DIRS.
set -euo pipefail
cd "$(dirname "$0")/../.."

OUT="${1:-_site}"
PUBLIC_DIRS=(images files data .well-known)

rm -rf "$OUT"
mkdir -p "$OUT"

# Top-level pages, styles and scripts.
cp ./*.html ./*.css ./*.js "$OUT"/
cp CNAME "$OUT"/
for f in robots.txt sitemap.xml favicon.ico 404.html; do
  [ -f "$f" ] && cp "$f" "$OUT"/
done

for d in "${PUBLIC_DIRS[@]}"; do
  [ -d "$d" ] && cp -R "$d" "$OUT"/
done

# GitHub Pages runs Jekyll unless told not to; the site is plain files.
touch "$OUT/.nojekyll"

echo "Built $OUT: $(find "$OUT" -type f | wc -l | tr -d ' ') files"
