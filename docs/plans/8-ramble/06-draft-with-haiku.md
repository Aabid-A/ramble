# Draft issues and comments with one Haiku call

### Why

Drafting messy speech into issues is the one job given to a model; one call per ramble keeps tokens low.

### Acceptance criteria

- [ ] A drafting interface `draft(segments, candidates) → drafts` with one Claude Haiku 5.5 implementation (`claude-haiku-5-5`, effort low) using structured JSON output.
- [ ] The request holds only the cleaned segments, the chosen repo or the top three close candidates with one-line descriptions, any candidate issue's number and title, and short fixed instructions. No raw audio, no full transcription noise, no other repo data.
- [ ] Each draft returns: repo, new issue or comment on issue N, title, Problem, Wanted outcome, Limits (empty when nothing was said), merged segment ids, and `unsure` with candidates when it cannot pick a repo. At most 5 drafts.
- [ ] Token counts in and out are returned for the stage panel and history. A recorded 30-second, three-repo ramble stays under 1,500 tokens.
- [ ] "Tell me more" (one update item's description and diff summary) and "redo N: …" go through the same client.
- [ ] Missing key or a failed call returns the spec's messages; the segments are kept.
- [ ] `docs/learn/drafting.md` explains structured output and why only close calls reach the model, with a Mermaid diagram.

### How it will be proven

Integration tests with a fake model client checking the request body and parsing recorded responses; one real call's token counts in the PR.

### Type

feature

### Difficulty

normal

### Files

src/lib/drafting/, docs/learn/drafting.md

### Context

ADR 0002. GLOSSARY.md: draft, segment. Spec: Decisions → Drafting. Use the claude-api skill and the current Anthropic docs for the request shape.

### Blocked by

05
