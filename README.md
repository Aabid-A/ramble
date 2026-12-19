# Ramble

Talk to my GitHub repos and code factory by voice from my laptop.

A local web app in TypeScript (Next.js), run on a Mac and opened on localhost.
It is built by the code factory: work goes through issues and reviewed PRs.
See `PRODUCT.md`, `ARCHITECTURE.md` and `AGENTS.md`.

## Run it

Needs Node 22 (`.nvmrc`; run `nvm use` if you use nvm).

```sh
npm install
npm run dev
```

Then open http://localhost:3000.

## Check a change

```sh
scripts/check.sh          # everything: install, format, lint, typecheck, unit tests, build, UI checks
scripts/check.sh --quick  # format, lint, typecheck and only the affected unit tests
```

The UI checks drive a real browser. Install it once with `npx playwright install chromium`.
