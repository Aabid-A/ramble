# Add speed budgets for the local stages

### Why

Speed is part of the product (PRODUCT.md principle 3), so the local stages get budgets that fail `scripts/check.sh` when broken.

### Acceptance criteria

- [ ] A bench command runs cleaning, splitting and matching over the fixture rambles and prints p95 milliseconds as JSON.
- [ ] `factory.json` `perf` has budgets for that p95 and for the update templating, set from measured numbers with headroom, stated in the PR.

### How it will be proven

`scripts/check.sh` output showing the perf checks pass, and failing when a budget is lowered below the measurement.

### Type

feature

### Difficulty

easy

### Files

factory.json, src/lib/pipeline/bench.ts

### Context

TESTING.md → Speed budgets. `factory.json` is a protected path, so this PR waits for the owner.

### Blocked by

05, 02
