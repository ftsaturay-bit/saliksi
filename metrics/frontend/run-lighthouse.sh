#!/usr/bin/env bash
# Runs Lighthouse 3x per page, mobile (default throttling) and desktop, against the production build on :3001.
PAGES="researcher topic-generator credibility aitools writer citation defenders library"
OUT=lighthouse
for p in $PAGES; do
  for preset in mobile desktop; do
    for i in 1 2 3; do
      extra=""; [ "$preset" = desktop ] && extra="--preset=desktop"
      npx --yes lighthouse@12 "http://localhost:3001/$p" $extra --only-categories=performance,accessibility,best-practices,seo \
        --output=json --output-path="$OUT/${p}_${preset}_$i.json" --chrome-flags="--headless=new" --quiet || echo "FAIL $p $preset $i"
    done
  done
  echo "done $p"
done
