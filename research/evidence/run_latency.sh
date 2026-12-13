#!/bin/sh
# Usage: run_latency.sh <learner sqlite> <catalog root> <out.jsonl> [runs=20]
# Copies the learner DB to a temp file first (the view may write snapshots), then times fresh processes.
set -eu
here=$(cd "$(dirname "$0")" && pwd); root=$(cd "$here/../.." && pwd)
tmp=$(mktemp -d); cp "$1" "$tmp/learner.sqlite3"
: > "$3"
i=0; while [ "$i" -lt "${4:-20}" ]; do node "$here/latency.mjs" "$root" "$tmp/learner.sqlite3" "$2" >> "$3"; i=$((i+1)); done
rm -rf "$tmp"; echo "wrote $3"
