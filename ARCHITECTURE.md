# Architecture

Where things go in this project. Agents read it while building (`code-structure`
skill); reviewers hold the diff to it. Keep it to one screen. Decisions and
their reasons live in `docs/adr/`.

## Stack

- TypeScript, Next.js, Node.js.
- A local web app on the owner's Mac: started by one command and opened on
  localhost. No hosting and no domain.
- Why this stack: `docs/adr/0001-stack.md`. Node 22 (`.nvmrc`); `npm run dev` serves
  http://localhost:3000.

## Where things go

- `src/app/`      Next.js App Router: `layout.tsx`, `page.tsx` and future routes. Pages and
  route handlers orchestrate; they hold no domain logic.
- `src/lib/`      server-side and pure code, one module per job. Side effects (shelling out
  to `gh`, local binaries) live here, never in components. Unit tests sit beside the code
  as `*.test.ts` (Vitest, `src/**` only).
- `src/styles/`   `tokens.css`, the design tokens; `src/app/globals.css` loads the base styles.
- `public/`       static assets, once there are any.
- `tests/ui/`     the UI kit's Playwright checks, run by `scripts/ui-check.sh`.
- `scripts/`      `check.sh` (the one proof command) and the factory's check scripts.
- `docs/adr/`     decisions and why; `docs/plans/<n>-<slug>/` specs.

## Owners

- Everything: @Aabid-A.
