# Testing

What a change must prove before it ships. Agents read this while building
(`prove` skill); reviewers hold the PR to it. `scripts/check.sh` runs all of it.

## What to test, and where

| Level | Proves | Use it for |
|---|---|---|
| Unit | one module's behaviour through its public interface | domain logic, calculations, parsing, edge cases |
| Integration | modules working together across a real boundary (database, HTTP, queue) | services, API routes, data access |
| End to end | a person's task works in the real app | one test per user-facing flow; the happy path and its main failure |

Push each test as low as it will go: a rule that a unit test can prove doesn't
need a browser.

## Rules

1. **Every change in behaviour has a test that fails without it.** For a bug,
   write the failing test first; it is the before/after evidence.
2. **Test behaviour, not internals.** A refactor that keeps behaviour must not
   break a test. If it does, the test was wrong: fix the test in its own commit.
3. **Every acceptance criterion maps to a test or to named evidence.** Say
   which in the PR. "(needs you)" criteria are the only exception.
4. **A UI task ships an end-to-end test of its main flow**, driven by
   accessible names and roles, not CSS selectors. Its screens are in
   `ui.config.json` `routes`, so the UI checks cover them, and whatever keeps
   moving on them is declared with `data-motion`, so the motion check can tell
   the lead from a leak.
5. **No flaky tests.** No sleeps, no retries added to get green, no dependence
   on test order, the clock or the network. A flaky test is fixed or deleted
   the day it is found, never skipped.
6. **Tests are fast and independent.** Each sets up its own data and cleans up.
   The whole unit suite runs in seconds.
7. **Never weaken a test to pass.** Deleting an assertion, loosening a budget
   or adding an ignore entry in `ui.config.json`, or accepting a new visual
   baseline is a decision: name it under Assumptions in the PR with the
   measured number and the reason.

## Speed budgets

Where speed is part of the product (a cursor that follows a hand, a page that
must load fast, a command people run all day), set a budget for each number
that matters in `factory.json` under `"perf"`, and `scripts/check.sh` fails
when one is broken (`scripts/perf-check.py`). Each budget runs a command that
prints a JSON object on its last line:

```json
"perf": [
  {"name": "frame time p95", "command": "python3 -m app.bench --clip tests/fixtures/swipe.mp4",
   "metric": "p95_ms", "max": 33},
  {"name": "frames per second", "command": "python3 -m app.bench --clip tests/fixtures/swipe.mp4",
   "metric": "fps", "min": 28}
]
```

Measure on recorded input, not a live device, so runs are comparable. Report
a percentile, not an average. A change that may cost speed shows the numbers
before and after in its PR. Raising a budget follows rule 7. Web pages also
have the UI kit's own speed and weight budgets.

## This project

- Unit tests: Vitest. They sit next to the code they test as `src/**/*.test.ts`.
  Run all with `npm test`; one file with `npx vitest run src/lib/app-info.test.ts`.
- End-to-end tests: Playwright, in `tests/e2e/`. The full `scripts/check.sh` runs
  them against its production build, so the CI `checks` job and the nightly
  health run cover them; `--quick` does not. To run them alone:
  `npx playwright test -c tests/e2e/playwright.config.ts` (it builds first).
  They need Chromium: `npx playwright install chromium`.
- A test that needs to be heard taps long enough for audio to arrive: the fake
  microphone plays a loud tone, and `untilHeard` (`tests/e2e/mic.ts`) waits for
  it before the tap that stops.
- UI checks: the UI kit's Playwright suite in `tests/ui/`, run by `scripts/ui-check.sh`
  against a production build (`npm run build && npm run preview`). CI skips it for now
  (`UI_CHECK=skip` in `.github/workflows/checks.yml`) until browsers and Linux visual
  baselines are wired in.
