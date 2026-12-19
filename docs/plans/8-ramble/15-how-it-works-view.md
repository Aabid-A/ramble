# Build the How it works view

### Why

The owner wants to learn what goes into each stage, with their own last ramble as the example.

### Acceptance criteria

- [ ] A route opened from a stage in the stage panel shows that stage's Mermaid diagram from `docs/learn/`, a short explanation and "Your last ramble" with its real values (for repo matching: the words, their sound-alike codes and the score sum per repo).
- [ ] With no ramble, or history off, it uses a built-in sample labelled "Sample" and says why.
- [ ] "Back to Ramble", Esc and browser back return to the main screen with the stage panel open and drafts untouched.
- [ ] The route is in `ui.config.json` `routes`; works at 375 px.
- [ ] Matches the chosen direction (needs you)

### How it will be proven

End-to-end test: open from the repo matching stage, check the values, go back with the panel open. Screenshots at 375 and 1280 px.

### Type

ui

### Surfaces

How it works

### Difficulty

normal

### Files

src/app/how-it-works/, tests/e2e/how-it-works.spec.ts, ui.config.json

### Context

Spec: Journey 6, States (How it works). `docs/learn/` pages from tasks 03 to 06. The directions PR's chosen option.

### Blocked by

11, 09, 14
