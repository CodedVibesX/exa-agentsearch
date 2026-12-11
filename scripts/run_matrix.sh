#!/usr/bin/env bash
# The exact set of runs behind the published numbers. Safe to start again: finished runs are skipped.
# Usage: bash scripts/run_matrix.sh [parallel]
# Before the first run: npm install, put your Exa key in .env, and bash scripts/fetch_plugin.sh
set -u
P="${1:-8}"
A="questions/questions.json"
B="questions/questions_b.json"
# The same three texts in two places each, and the project line next to Exa's hosted connector.
# projectneutral, in two arms below, is a control for the project file itself.
GRID="instructions,serverline,serveralways,projectprefer,projectline,projectalways,hostedline"

# 1. First question set, four web tools loaded from the start.
node src/runner.mjs --label main --questions "$A" --conditions "shipped,hosted,plugin,neutral,short,when,$GRID,projectneutral" --repeats 3 --parallel "$P"
# 2. First question set, Claude Code's full default tool set (web tools behind the tool search step).
node src/runner.mjs --label deferred --questions "$A" --toolset default --conditions "shipped,hosted,plugin,neutral,when,$GRID,projectneutral" --repeats 3 --parallel "$P"
# 3. Second question set, the same two arms.
node src/runner.mjs --label setb --questions "$B" --conditions "shipped,hosted,plugin,neutral,short,when,$GRID" --repeats 3 --parallel "$P"
node src/runner.mjs --label deferredb --questions "$B" --toolset default --conditions "shipped,hosted,plugin,$GRID" --repeats 3 --parallel "$P"
# 4. Full sessions, left to finish, to count every call of a session.
node src/runner.mjs --label full --questions "$A" --mode full --conditions "shipped,hosted,plugin,$GRID,projectneutral" --repeats 1 --parallel 4 --timeout 300
# 5. A second model.
node src/runner.mjs --label opus --questions "$A" --model claude-opus-5-5 --conditions "shipped,hosted,$GRID" --repeats 2 --parallel "$P"

# 6. Bring every record up to the current parser, refresh the run details, rebuild the report.
bash scripts/finalize.sh
