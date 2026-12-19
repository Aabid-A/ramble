# Gather the update from GitHub and Herdr

### Why

The update is the catch-up the owner opens Ramble for: Needs you, In flight and Done across the watched repos, at zero tokens.

### Acceptance criteria

- [ ] Per watched repo, one `gh` GraphQL query gathers: PRs waiting for the owner's review, `needs-human` issues, plan PRs with unticked "Decisions for you", failing checks on the default branch (Needs you); `in-progress` issues and open agent PRs not waiting on the owner (In flight); PRs merged and issues closed since the last update heard (Done). Repos are queried in parallel.
- [ ] `hc ls --json` agents map to a repo by `cwd`: `blocked` and `error` go under Needs you, `working` under In flight; `idle` and `done` are left out. No `hc` installed means no Herdr items, not an error.
- [ ] Templates turn items into exactly the sentences in the spec's Copy, numbered across Needs you, plus the count line and the end line. When the spoken update would pass about a minute, In flight and Done become counts.
- [ ] The first update covers 24 hours; the last-heard time is saved only when the owner finishes or says "that's enough".
- [ ] One repo's failed fetch yields "Couldn't check {repo}" and the rest still return.
- [ ] A route returns the items and sentences; with 14 watched repos it answers in under 5 seconds on the owner's Mac (timing in the PR).

### How it will be proven

Unit tests on recorded GraphQL and `hc ls --json` responses asserting the parts and exact sentences; a timed run against the owner's real repos pasted in the PR.

### Type

feature

### Difficulty

hard

### Files

src/lib/update/, src/lib/herdr/, src/app/api/update/

### Context

GLOSSARY.md: update, Needs you, In flight, Done, watched repo, factory agent. Spec: Experience → Copy (spoken), Decisions → Update, Assumptions (Herdr statuses, last heard).

### Blocked by

01
