#!/usr/bin/env bash
# Start Ramble's dev server on a free port, owned by this run.
# usage: launch.sh <task-slug>      -> writes .artifacts/<task>/run.env (PORT, PID, URL, DIR)
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
task="${1:?usage: launch.sh <task-slug>}"
dir=".artifacts/$task"; mkdir -p "$dir"
[ -d node_modules/next ] || npm ci --no-audit --no-fund >&2
port=$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])')
nohup npx next dev --port "$port" >"$dir/server.log" 2>&1 &
pid=$!
printf 'PORT=%s\nPID=%s\nURL=http://localhost:%s\nDIR=%s\nROOT=%s\n' "$port" "$pid" "$port" "$dir" "$PWD" >"$dir/run.env"
for _ in $(seq 1 60); do
  # ready = the home page renders the app name, not just that the port answered
  if curl -fs "http://localhost:$port/" 2>/dev/null | grep -Eq '<h1[^>]*>(<[^>]+>)*Ramble<'; then echo "ready: http://localhost:$port (pid $pid)"; exit 0; fi
  kill -0 "$pid" 2>/dev/null || { echo "server exited; see $dir/server.log" >&2; exit 1; }
  sleep 1
done
echo "not ready after 60s; see $dir/server.log" >&2; exit 1
