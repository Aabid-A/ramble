#!/usr/bin/env bash
# Read-only check that this run's server is up, is this worktree's build, and owns its port.
# usage: doctor.sh <task-slug>
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
task="${1:?usage: doctor.sh <task-slug>}"
. ".artifacts/$task/run.env"
ok=1; say() { echo "$1"; }
kill -0 "$PID" 2>/dev/null && say "ok   process $PID alive" || { say "FAIL process $PID not running"; ok=0; }
owner=$(lsof -nP -iTCP:"$PORT" -sTCP:LISTEN -t 2>/dev/null | head -1 || true)
[ -n "$owner" ] && say "ok   port $PORT listened by pid $owner" || { say "FAIL nothing listens on $PORT"; ok=0; }
cwd=$(lsof -a -p "${owner:-0}" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p' | head -1 || true)
[ "$cwd" = "$ROOT" ] && say "ok   server runs from this worktree" || { say "FAIL server cwd '$cwd' is not $ROOT"; ok=0; }
curl -fs "$URL/" | grep -Eq '<h1[^>]*>(<[^>]+>)*Ramble<' && say "ok   home page renders" || { say "FAIL home page has no h1 reading Ramble"; ok=0; }
[ "$ok" = 1 ]
