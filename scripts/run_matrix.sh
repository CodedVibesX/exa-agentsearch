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
# The runner exits with a failure when Exa refuses a call for lack of credits. Nothing more is started then.
run() { node src/runner.mjs "$@" || { echo "Stopped. Fix the cause above, then start this script again: finished runs are skipped."; exit 1; }; }

GRID="instructions,serverline,serveralways,projectprefer,projectline,projectalways,hostedline"
# The hosted connector and the plugin with the server's own default tool list (it includes a research agent tool).
# No full sessions for these: the research agent tool is not allowed to run, which would bend a whole session.
ASIS="hostedfull,pluginfull,hostedfullline"

# 1. First question set, four web tools loaded from the start.
run --label main --questions "$A" --conditions "shipped,$ASIS,hosted,plugin,neutral,short,when,$GRID,projectneutral" --repeats 3 --parallel "$P"
# 2. First question set, Claude Code's full default tool set (web tools behind the tool search step).
run --label deferred --questions "$A" --toolset default --conditions "shipped,$ASIS,hosted,plugin,neutral,when,$GRID,projectneutral" --repeats 3 --parallel "$P"
# 3. Second question set, the same two arms.
run --label setb --questions "$B" --conditions "shipped,$ASIS,hosted,plugin,neutral,short,when,$GRID" --repeats 3 --parallel "$P"
run --label deferredb --questions "$B" --toolset default --conditions "shipped,$ASIS,hosted,plugin,$GRID" --repeats 3 --parallel "$P"
# 4. Full sessions, left to finish, to count every call of a session.
run --label full --questions "$A" --mode full --conditions "shipped,hosted,plugin,$GRID,projectneutral" --repeats 1 --parallel 4 --timeout 300
# 5. A second model.
run --label opus --questions "$A" --model claude-opus-5-5 --conditions "shipped,$ASIS,hosted,$GRID" --repeats 2 --parallel "$P"

# 6. Bring every record up to the current parser, refresh the run details, rebuild the report.
bash scripts/finalize.sh
