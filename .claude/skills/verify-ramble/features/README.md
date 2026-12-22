# Ramble feature map

One file per user-facing feature. Read the file for the feature you touch
before driving it. Update it in the same PR as the feature.

## Baseline

- Launch with `scripts/launch.sh <task>`; the app starts empty (no data, no auth).
- No env vars are needed. Voice and GitHub access do not exist yet.
- Viewport 1280 wide unless the feature is about layout; also try 375.

## Driving conventions

- Headless Chromium via `scripts/shot.mjs` or a Playwright script.
- Find things by role and accessible name. No CSS selectors, no coordinates.
- Treat any console error as a failure.

## Proof rules

- Screenshot plus visible text for every state a feature can show.
- Save into `.artifacts/<task>/`; name pairs `before-*` and `after-*`.
- Say what you could not check. Never claim an unobserved pass.

## Index

| Feature | File |
|---|---|
| Home page | [home-page.md](home-page.md) |
| Answering a read-back | [read-back-answer.md](read-back-answer.md) |

Planned, no file until they exist: voice capture, repo picker, issue drafting,
factory status update, action confirmation (see the open questions in `PRODUCT.md`).
