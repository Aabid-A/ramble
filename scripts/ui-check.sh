#!/usr/bin/env bash
# The UI brake: token and asset lint, then accessibility, states, layout, type, media, motion, 3D scene,
# speed, weight and visual checks in a real browser. scripts/check.sh runs this.
# Settings: ui.config.json. Budgets: tests/ui/budgets.json. Numbers measured: .artifacts/ui/report.md.
#
#   scripts/ui-check.sh            run everything
#   scripts/ui-check.sh motion     run one check file (a11y states layout media motion scene speed weight visual)
#   scripts/ui-check.sh --update   accept the current screens as the new visual baselines
#   UI_VIDEO=1 scripts/ui-check.sh motion   also record video of each test, as motion evidence for the PR
set -euo pipefail
cd "$(dirname "$0")/.."

# an override that names no budget would leave the default in force without anyone noticing
python3 - <<'PY'
import json, sys
defaults = json.load(open("tests/ui/budgets.json", encoding="utf-8"))
mine = json.load(open("ui.config.json", encoding="utf-8")).get("budgets", {})
if not isinstance(mine, dict):
    sys.exit('ui-check: "budgets" in ui.config.json is an object, like tests/ui/budgets.json')
def unknown(mine, defaults, path):
    for key, value in mine.items():
        if key.startswith("//"):
            continue  # a comment
        if key not in defaults or isinstance(value, dict) != isinstance(defaults[key], dict):
            yield f"{path}.{key}"
        elif isinstance(value, dict):
            yield from unknown(value, defaults[key], f"{path}.{key}")
names = list(unknown(mine, defaults, "budgets"))
if names:
    sys.exit(f"ui-check: ui.config.json sets {', '.join(names)}, which tests/ui/budgets.json does not define. Use the names in that file.")
PY

python3 scripts/ui-lint.py
python3 scripts/asset-lint.py

for pkg in @playwright/test @axe-core/playwright; do
  [ -d "node_modules/$pkg" ] || { echo "ui-check: missing $pkg. Run: npm install -D @playwright/test @axe-core/playwright" >&2; exit 1; }
done

if [ "${1:-}" = "--update" ]; then
  exec npx playwright test -c playwright.ui.config.ts visual --update-snapshots
fi
exec npx playwright test -c playwright.ui.config.ts "$@"
