# Speak sentences with macOS say

### Why

Ramble answers by voice, and the voice visual must move with Ramble's own speech, so audio is rendered on the Mac and played through the page.

### Acceptance criteria

- [ ] A speech interface `speak(sentence) → audio` with one implementation using `say` (run with `execFile`, the sentence as an argument, never a shell string) and the voice from settings, defaulting to the system voice.
- [ ] A route returns the audio for one sentence in a format the browser plays; the first sentence of a list is ready before the rest are rendered.
- [ ] `say` failing returns a typed error, not a crash.
- [ ] `docs/learn/speech.md` explains text to speech with a Mermaid diagram of sentence → `say` → audio → Web Audio → voice visual.

### How it will be proven

Unit test with a fake runner checking the argument array; a route test returning audio bytes; the rendered diagram on GitHub.

### Type

feature

### Difficulty

easy

### Files

src/lib/speech/, src/app/api/speech/, docs/learn/speech.md

### Context

ADR 0002. Spec: Decisions → Speech. Direction: voice behind one interface so a neural voice can replace it later.

### Blocked by

_No response_
