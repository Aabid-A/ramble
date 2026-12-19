# Keep the history and work out the goal numbers

### Why

The history is the dataset for later training and the only source of the PRODUCT.md goal numbers.

### Acceptance criteria

- [ ] Each ramble appends one JSON line to `~/.ramble/history/`: stage outputs, timings, tokens, drafts, and what the owner did (yes, drop, redo, repo changed, corrections). Its audio is kept as 16 kHz mono Opus beside it.
- [ ] "history off" stops new records; "forget that" deletes the last ramble's line and audio after a read-back.
- [ ] Stats compute the five goal numbers from PRODUCT.md (Right repo, Right draft, Catch up quickly, Ramble to drafts, Few tokens) over the last 30 days, and a route returns them.
- [ ] The last ramble can be read back for the stage panel and the How it works view.

### How it will be proven

Unit tests on a fixture history computing each number; a test that "forget that" removes both files.

### Type

feature

### Difficulty

normal

### Files

src/lib/history/, src/app/api/stats/

### Context

GLOSSARY.md: history. PRODUCT.md Goals. Spec: Success measure, Decisions → History and stats.

### Blocked by

08
