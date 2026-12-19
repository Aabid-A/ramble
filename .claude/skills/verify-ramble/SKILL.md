---
name: verify-ramble
description: Use when proving Ramble behaviour in the real app: launch the local Next.js app on its own port, check it is healthy, drive it in a headless browser and capture screenshots and text as evidence. Used by prove and design-review.
---

# Verify Ramble

Ramble is a local web app (Next.js, localhost). A person opens a page in a
browser, so verification means launching the real dev server and driving the
page the way a person sees it. `<task>` below is a short slug, e.g. `6-home`.
All helpers run from anywhere inside the worktree.

## Launch

```
.claude/skills/verify-ramble/scripts/launch.sh <task>
```

Installs dependencies if `node_modules` is missing, starts `next dev` on a
**free random port** (3000 is often taken by someone else's server), and waits
until the home page actually renders a level-1 heading reading "Ramble", not just until the port
answers. Writes `.artifacts/<task>/run.env` (`PORT`, `PID`, `URL`, `DIR`, `ROOT`)
and the server log to `.artifacts/<task>/server.log`. The app has no database,
seed data or auth yet, so every launch starts empty. Two worktrees can run side
by side because each gets its own port.

## Doctor

```
.claude/skills/verify-ramble/scripts/doctor.sh <task>
```

Read-only. Checks the recorded process is alive, the port is listened on, the
listener runs from **this** worktree (not another branch's server), and the home
page renders. Run it first whenever a screenshot looks wrong or stale.

## Drive

```
node .claude/skills/verify-ramble/scripts/shot.mjs <task> <name> [route=/] [width=1280]
```

Opens the route in headless Chromium (Playwright, already a dev dependency),
waits for the level-1 heading, and writes `<name>.png` (full page) and
`<name>.txt` (HTTP status, console errors, visible text of `<main>`) to
`.artifacts/<task>/`. For anything beyond a screenshot, write a small Playwright
script in the same style and use roles and accessible names (`getByRole`), never
CSS selectors or coordinates. Widths the UI checks use: 375, 768, 1280.
Routes today: `/` only (see `ui.config.json`).

## Evidence

Save to `.artifacts/<task>/` (gitignored): before and after screenshots with
the same name pattern (`before-home.png`, `after-home.png`), the `.txt`
alongside, and `server.log` if the server printed errors. Use the real page,
not a test-only route. Console errors count as a failure. When a feature has a
side effect (a file, a GitHub call, stored data), check that too, and add it to
the feature file. `evidence.md` follows `prove`.

## Cleanup

```
.claude/skills/verify-ramble/scripts/cleanup.sh <task>
```

Stops only the pid recorded by `launch.sh` and its children, then confirms the
port is free. Never kill by process name or port number: another agent's server
may be running. Evidence stays.

## Human-only checks

Nothing is human-only yet. When voice input lands (see `PRODUCT.md`), the
microphone and how speech feels cannot be scripted: mark those criteria
"(needs you)" and, per `create-verification-skill`, add recorded audio clips
under `tests/fixtures/` and a headless mode that reads a clip.

## Feature map

`features/README.md` indexes one file per user-facing feature. Change a
feature, change its file in the same PR.
