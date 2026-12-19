# Turn the voice visual into the stage hologram, with the stage panel

### Why

Watching a ramble get cleaned, split and allocated is the owner's way of learning the NLP stages, and it shows why a repo was picked.

### Acceptance criteria

- [ ] When a ramble stops, the particles break into the hologram and play each stage's events as the stage finishes: the words split into tokens, removed words fall away, segments split off, repo names and key words light up, repos show their top-three score bars, segments move to their repo and form draft cards, a segment matching an issue snaps to it. Then the visual settles back.
- [ ] Nothing waits on the animation: the review panel and read-back come as soon as drafting returns, and the hologram skips ahead if behind.
- [ ] The stage panel lists every stage with its input, output, token count and time; a correction applied from the vocabulary is marked; editing a word there re-runs from cleaning.
- [ ] Under reduced motion the stage panel alone shows the same results.
- [ ] Matches the chosen direction (needs you)

### How it will be proven

End-to-end test asserting the stage panel's values for a recorded ramble; labeled hologram frames for one clear and one close ramble; `scripts/ui-check.sh` passing.

### Type

ui

### Surfaces

Main screen

### Difficulty

hard

### Files

src/app/_components/voice-visual/, src/app/_components/stage-panel/, tests/e2e/stages.spec.ts

### Context

Spec: Journeys 3 and 5, Direction (stage visual). Stage events from task 05. The directions PR's chosen option.

### Blocked by

11, 05, 13
