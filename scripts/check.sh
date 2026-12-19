#!/usr/bin/env bash
# factory-check: supports --quick
# The one command that proves a change is OK. Agents, git hooks and CI all run
# this, so local and CI results match. Exit non-zero on any failure.
#
# Fill in the example commands for this project's stack, then delete the guard below.
set -euo pipefail
cd "$(dirname "$0")/.."

mode=full
case "${1:-}" in
  --quick) mode=quick; shift ;;
esac
if [ "$#" -ne 0 ]; then echo "usage: scripts/check.sh [--quick]" >&2; exit 2; fi

echo "== whitespace"
base="${CHECK_BASE:-origin/main}"
if git rev-parse --verify -q "$base" >/dev/null; then
  git diff --check "$base"...HEAD || { echo "whitespace errors"; exit 1; }
fi
git diff --check && git diff --cached --check || { echo "whitespace errors in uncommitted changes"; exit 1; }

# --- guard: remove once real checks are filled in -------------------------
echo "scripts/check.sh has no project checks yet. Fill in install, lint," >&2
echo "typecheck and test below (see the setup issue), then remove this guard." >&2
exit 1
# ---------------------------------------------------------------------------

if [ "$mode" = full ]; then
  echo "== install"
  # Example: npm ci  |  pnpm install --frozen-lockfile  |  uv sync
fi

echo "== changed source and stack lint"
python3 scripts/slop-check.py

echo "== format and lint"
# Example: npm run lint

echo "== typecheck"
# Example: npx tsc --noEmit

echo "== unit tests"
# Example: npm test. For quick runs, use the stack's affected-test selector
# against CHECK_BASE (including local edits). The whole unit suite is a safe default.

if [ "$mode" = quick ]; then exit 0; fi

echo "== integration"
# Example: npm run test:e2e

echo "== speed budgets (factory.json \"perf\")"
python3 scripts/perf-check.py

if [ -f ui.config.json ]; then
  echo "== ui (tokens, assets, accessibility, states, layout, motion, 3D, speed, weight, visual)"
  scripts/ui-check.sh
fi

echo "ALL CHECKS PASSED"
