# Architecture

Where things go in this project. Agents read it while building (`code-structure`
skill); reviewers hold the diff to it. Keep it to one screen. Decisions and
their reasons live in `docs/adr/`.

## Stack

- TypeScript, Next.js, Node.js.
- A local web app on the owner's Mac: started by one command and opened on
  localhost. No hosting and no domain.
- Not scaffolded yet: the first setup task adds Next.js and fills in
  `scripts/check.sh`.

## Where things go

<!-- Your real layout, e.g.:
- src/actions/   entry points: validate, call services, shape the response
- src/services/  one module per domain operation
- src/lib/       pure helpers
- tests mirror src/
-->

## Owners

- Everything: @Aabid-A.
