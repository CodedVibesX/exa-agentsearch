#!/usr/bin/env bash
# Fetches Exa's official Claude Code plugin at the commit the official plugin directory pointed to on 2026-12-10.
# The plugin is the exa-mcp-server repository (MIT). It is not copied into this repository.
set -eu
mkdir -p vendor
rm -rf vendor/exa-plugin
git clone -q https://github.com/exa-labs/exa-mcp-server.git vendor/exa-plugin
git -C vendor/exa-plugin checkout -q 15ffb50519e719dc791cdc750ce5ed1934c0a1ed
echo "plugin at $(git -C vendor/exa-plugin log -1 --format='%h %cd' --date=short)"
