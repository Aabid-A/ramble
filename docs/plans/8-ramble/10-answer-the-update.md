# Answer the update by voice

### Why

The owner steers agents from the update without opening GitHub; every write is read back first.

### Acceptance criteria

- [ ] "reply: …" posts a comment on the item's PR or issue; "revise: …" posts `/revise …` on a factory repo's PR.
- [ ] "option X" ticks exactly that option under "Decisions for you" in a plan PR's body and leaves every other line unchanged.
- [ ] Unblocking a `needs-human` issue posts the owner's words and swaps the label to `ready`.
- [ ] "approve" approves the PR with `gh pr review --approve`.
- [ ] Each action returns the read-back line from the spec's Copy and runs only after "yes"; "no", "cancel" or Esc change nothing.
- [ ] "tell me more" returns a short spoken summary of one item through the drafting client.
- [ ] There is no merge, close or delete action.

### How it will be proven

Integration tests with a fake `gh` recording argument arrays for each action, including the PR body before and after a decision tick.

### Type

feature

### Difficulty

normal

### Files

src/lib/replies/, src/app/api/replies/

### Context

Spec: Journey 2, Direction (Answering), Copy (read-backs). PRODUCT.md non-goals 3 and 5.

### Blocked by

02, 07
