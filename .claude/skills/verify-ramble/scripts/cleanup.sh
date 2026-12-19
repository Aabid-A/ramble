#!/usr/bin/env bash
# Stop only the server this run started (by recorded pid and its children). Evidence stays.
# usage: cleanup.sh <task-slug>
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
task="${1:?usage: cleanup.sh <task-slug>}"
. ".artifacts/$task/run.env"
stop() { for c in $(pgrep -P "$1" 2>/dev/null || true); do stop "$c"; done; kill "$1" 2>/dev/null || true; }
stop "$PID"
sleep 1
lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1 && { echo "port $PORT still listening" >&2; exit 1; }
echo "stopped pid $PID; evidence kept in $DIR"
