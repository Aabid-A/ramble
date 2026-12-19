# Home page

The page a person lands on at `/`: the app name and a one-line tagline. It is
the only screen today.

## Sub-features
- `title`: the level-1 heading reads "Ramble" (`appName` in `src/lib/app-info.ts`).
- `tagline`: a paragraph under it reads "Talk to your GitHub repos and code factory by voice."
- `theme`: light and dark follow the system setting (`ui.config.json` themes).
- `responsive`: readable with no horizontal scroll at 375, 768 and 1280 px.

## How to get to it (user's view)
- Open the app's localhost URL.

## Driving it
Preconditions: server launched and `doctor.sh` green.
- **Open the page**: `node .claude/skills/verify-ramble/scripts/shot.mjs <task> home / 1280` → status 200, 0 console errors, text is `Ramble` then the tagline, `home.png` shows both.
- **Narrow screen**: `node .claude/skills/verify-ramble/scripts/shot.mjs <task> home-375 / 375` → same text, no clipped or overlapping content.

## Human-only
- Nothing yet.

## Gotchas
- `next dev` compiles on first request; the first load is slow. `launch.sh` already warms the page.
- The tagline text lives in `src/lib/app-info.ts`; if the copy changes, update this file.
