#!/usr/bin/env bash
# factory-check: supports --quick
# The one command that proves a change is OK. Agents, git hooks and CI all run
# this, so local and CI results match. Exit non-zero on any failure.
#   --quick  skips install, build, the end-to-end and UI checks, and runs only affected unit tests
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

if [ "$mode" = full ]; then
  echo "== install"
  npm ci --no-audit --no-fund
fi

echo "== no files that differ only in case (macOS and Windows checkouts can't hold both)"
case_clash=$(git ls-files -- src tests | tr '[:upper:]' '[:lower:]' | sort | uniq -d)
if [ -n "$case_clash" ]; then
  echo "files under src/ or tests/ differ only in case:"
  git ls-files -- src tests | while IFS= read -r f; do
    lower=$(printf '%s' "$f" | tr '[:upper:]' '[:lower:]')
    if printf '%s\n' "$case_clash" | grep -qxF "$lower"; then echo "  $f"; fi
  done
  exit 1
fi

echo "== changed source and stack lint"
python3 scripts/slop-check.py

echo "== format"
npx prettier --check .

echo "== lint"
npx eslint

echo "== typecheck"
npm run --silent typecheck

echo "== unit tests"
if [ "$mode" = quick ]; then
  # only the tests touched by changes since the base, local edits included
  quick_base="$base"
  git rev-parse --verify -q "$quick_base" >/dev/null || quick_base=HEAD
  npx vitest run --changed "$quick_base" --passWithNoTests
  exit 0
fi
npx vitest run

echo "== build"
npm run --silent build

echo "== speed budgets (factory.json \"perf\")"
python3 scripts/perf-check.py

echo "== end to end (tests/e2e, on the build above)"
E2E_BUILT=1 npx playwright test -c tests/e2e/playwright.config.ts

if [ "${UI_CHECK:-on}" = skip ]; then
  echo "== ui: skipped (UI_CHECK=skip)"
elif [ -f ui.config.json ]; then
  echo "== ui (tokens, assets, accessibility, states, layout, motion, 3D, speed, weight, visual)"
  scripts/ui-check.sh
fi

echo "ALL CHECKS PASSED"
