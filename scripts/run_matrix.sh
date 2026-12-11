#!/usr/bin/env bash
# The exact set of runs behind the published numbers. Safe to start again: finished runs are skipped.
# Usage: bash scripts/run_matrix.sh [parallel]
set -u
P="${1:-8}"
A="questions/questions.json"
B="questions/questions_b.json"
WEB="shipped,hosted,neutral,when,short,instructions,projectline"
DEF="shipped,hosted,neutral,when,instructions,projectline"

# 1. First question set, four web tools loaded from the start.
node src/runner.mjs --label main --questions "$A" --conditions "$WEB" --repeats 3 --parallel "$P"
# 2. First question set, Claude Code's full default tool set (web tools behind the tool search step).
node src/runner.mjs --label deferred --questions "$A" --toolset default --conditions "$DEF" --repeats 3 --parallel "$P"
# 3. Second question set, same two arms.
node src/runner.mjs --label setb --questions "$B" --conditions "$WEB" --repeats 3 --parallel "$P"
node src/runner.mjs --label deferredb --questions "$B" --toolset default --conditions "shipped,hosted,instructions,projectline" --repeats 3 --parallel "$P"
# 4. Full sessions, left to finish, to see whole call sequences.
node src/runner.mjs --label full --questions "$A" --mode full --conditions shipped,hosted --repeats 1 --parallel 4 --timeout 300
# 5. A second model.
node src/runner.mjs --label opus --questions "$A" --model claude-opus-5-5 --conditions shipped,hosted,instructions,projectline --repeats 2 --parallel "$P"

for L in main deferred setb deferredb full opus; do node src/runner.mjs --label "$L" --meta-only $( [ "$L" = deferred ] || [ "$L" = deferredb ] && echo "--toolset default" ) $( [ "$L" = setb ] || [ "$L" = deferredb ] && echo "--questions $B" ) $( [ "$L" = full ] && echo "--mode full" ) $( [ "$L" = opus ] && echo "--model claude-opus-5-5" ); done
node src/report.mjs
