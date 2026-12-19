# Recognise spoken commands

### Why

Answers, confirmations and settings are spoken; code recognises them so they cost no tokens and act the same way every time.

### Acceptance criteria

- [ ] A parser turns a cleaned transcription into a typed command or "ramble": next, repeat, stop, that's enough, tell me more, reply: …, revise: …, unblock: …, option X, approve, yes, no, cancel, file them, file N and M, drop N, redo N: …, watch R, stop watching R, focus on R…, focus off, call R "…", no I said X, forget that, history off, history on, try again. "ramble:" forces a ramble.
- [ ] Targets resolve "that" (the current item), "number 3" and "the radar one".
- [ ] Settings commands (watch, mute, focus, nickname, correction, history on or off) change `~/.ramble/` at once and say what changed ("Watching radar."); only GitHub writes and "forget that" (which deletes history) wait for a yes.
- [ ] Unknown phrases during the update return the spec's "I didn't get that" line.

### How it will be proven

Unit tests: every phrase in the spec's Copy and Journeys, plus near-misses that must stay a ramble.

### Type

feature

### Difficulty

normal

### Files

src/lib/commands/

### Context

Spec: Journeys 2, 5 and 7, Copy, Assumptions (command matching). GLOSSARY.md terms for each object.

### Blocked by

01
