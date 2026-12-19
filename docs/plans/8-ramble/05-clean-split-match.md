# Clean, split and match a ramble in code

### Why

These stages decide which repo and which issue each idea goes to, with no tokens; accuracy here is the Right repo goal.

### Acceptance criteria

- [ ] Cleaning removes fillers ("uh", "um", "like" as filler, "you know"), stutters and repeated words, and applies vocabulary corrections; each removal and correction is reported as an event.
- [ ] Splitting cuts the cleaned text at sentence breaks where the topic or the named repo changes, and at "also", "oh and", "another thing"; adjacent sentences about the same repo stay together.
- [ ] Repo matching scores every candidate repo per segment from exact names and nicknames, fuzzy matches, sound-alike codes and weighted seed words, and reports the top three with scores. A clear winner (top at least 0.6 and 0.2 ahead) is picked; otherwise the segment is marked close.
- [ ] Issue matching compares a segment with its repo's open issue titles and spoken numbers ("issue 12") and reports a candidate issue when it is a strong match.
- [ ] Each stage is a pure function returning output, timing and hologram events. A fixture set of at least 20 recorded multi-repo rambles (from the owner's real repos) passes with every segment on the expected repo.
- [ ] `docs/learn/cleaning.md`, `splitting.md`, `repo-matching.md` and `issue-matching.md` each explain the idea with a Mermaid diagram and a worked example.

### How it will be proven

Unit tests on the fixture rambles, with the per-segment scores printed in the PR for two examples (one clear, one close).

### Type

feature

### Difficulty

hard

### Files

src/lib/pipeline/, docs/learn/cleaning.md, docs/learn/splitting.md, docs/learn/repo-matching.md, docs/learn/issue-matching.md

### Context

GLOSSARY.md: segment, stage, vocabulary, watched repo, focus. ADR 0002. Spec: Journeys 3 and 4, Decisions → Stages, Assumptions ("clear winner").

### Blocked by

01
