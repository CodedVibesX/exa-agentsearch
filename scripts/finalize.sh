#!/usr/bin/env bash
# Rebuilds every record from the private raw streams with the current parser, refreshes the run details,
# and rebuilds the report. Run it after scripts/run_matrix.sh on the machine that holds runs_private/.
set -eu
B="questions/questions_b.json"
for L in main deferred setb deferredb full opus; do
  [ -f "runs/$L/records.jsonl" ] || continue
  node src/reparse.mjs --label "$L"
done
node src/runner.mjs --label main --meta-only
node src/runner.mjs --label deferred --toolset default --meta-only
node src/runner.mjs --label setb --questions "$B" --meta-only
node src/runner.mjs --label deferredb --questions "$B" --toolset default --meta-only
node src/runner.mjs --label full --mode full --meta-only
node src/runner.mjs --label opus --model claude-opus-5-5 --meta-only
node src/report.mjs
# The share card is a picture of three of the numbers: rebuild it when Chrome and puppeteer-core are at hand.
node tools/make_card.mjs || echo "Share card not rebuilt. npm run check-results will say so if it is now out of date."
