# Keep Ramble's local settings and work out the watched repos

### Why

Every later stage needs the watched repos, focus and the vocabulary, and the owner's data must live in `~/.ramble/`, never in the repo.

### Acceptance criteria

- [ ] One module owns `~/.ramble/` (created on first use, mode 700): `settings.json` (pins, mutes, focus, history on or off, last update heard), `vocabulary.json`, `anthropic-key` and `history/`. `ANTHROPIC_API_KEY` wins over the key file. No other module reads or writes the folder.
- [ ] Watched repos are the owner's repos pushed to in the last 30 days, plus pins, minus mutes; with focus on, only the focus repos count. Tested with recorded `gh repo list` output.
- [ ] Each repo carries: name, one-line description, whether it is a factory repo (`factory.json` at its root), and its seed words (repo name parts, README title words, GLOSSARY.md terms when present).
- [ ] The vocabulary seeds from the watched repos and holds corrections (heard → meant) and nicknames, with typed read and write functions.
- [ ] A route returns the watched repos with their factory flag; `gh` missing or signed out returns the plain message from the spec's Copy.

### How it will be proven

Unit tests through the module's public functions with a temporary home folder and recorded `gh` output; route test output.

### Type

feature

### Difficulty

normal

### Files

src/lib/store/, src/lib/repos/, src/app/api/repos/

### Context

GLOSSARY.md: watched repo, pin, mute, focus, vocabulary, history. Spec: Decisions → Local store, Repos. CODING_STANDARDS.md: parse `gh` output at the edge, `execFile` with argument arrays.

### Blocked by

_No response_
