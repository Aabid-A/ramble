# Cleaning: from what was said to what was meant

Speech is messy. People say "um", start a word twice and repeat themselves
while they think. Whisper writes all of that down. Cleaning takes it out before
any other stage reads the text, so a filler never counts as evidence for a repo
and a draft never quotes a stutter.

Cleaning is plain code with no model. Every change it makes is reported as an
event, so the stage panel can show what was removed and the main screen can
show the filler falling away.

## The four passes

```mermaid
flowchart LR
    T["Transcription"] --> C["1. Corrections<br/>heard → meant"]
    C --> S["2. Stutters<br/>th- the, a-airmouse"]
    S --> F["3. Fillers<br/>um, uh, like, you know"]
    F --> R["4. Repeats<br/>the the, when I when I"]
    R --> O["Cleaned text"]
    C -. event .-> E["Events<br/>corrected, removed"]
    S -. event .-> E
    F -. event .-> E
    R -. event .-> E
```

The text is split into words. Each word keeps the punctuation around it, so
removing one word can move a full stop onto the word before it.

1. **Corrections.** The vocabulary holds the owner's corrections, such as
   `minara → minaara`. Longer phrases are tried first, so "herder side bar"
   wins over "herder". Corrections run first because a corrected word can be a
   repo name that later stages need.
2. **Stutters.** A cut-off start followed by the whole word ("th- the") loses
   the cut-off part. A stutter written inside one word ("a-airmouse") keeps the
   whole word.
3. **Fillers.** "um", "uh", "er", "hmm" and the like always go. "You know"
   goes unless it is a question ("do you know why"). "Like" is the hard one;
   these rules are tried in order and the first that fits decides:
   1. Right after "I", "would", "I'd", "looks" and the like, it is the verb
      and stays, even with a comma after it ("I'd like, um, a dark mode").
   2. A comma after it marks the filler ("it takes, like, ten seconds").
   3. Before a number it means "about" and stays ("drops, like ten seconds").
   4. A comma before it marks the filler.
   5. Before a comparison it stays ("like the trackpad").
   6. It goes when it starts a sentence or follows words such as "it's",
      "and" or "should" ("it's like way too fast"); otherwise it stays.
   When in doubt, it stays: a filler left in costs little, a lost word can
   change the meaning.
4. **Repeats.** A word or pair of words said twice in a row is said once:
   "the the radar", "when I, when I pinch". "That that" and "had had" stay,
   because they are often correct English.

A comma before a removed filler stays when a new clause follows ("Code factory,
um, the digest" → "Code factory, the digest") and goes otherwise ("should, um,
show" → "should show").

## Worked example

From the fixture rambles (`src/lib/pipeline/fixtures/rambles.json`):

> Um, so the airmouse scroll is like way too fast, it jumps a whole page. Uh,
> it should slow down when I, when I pinch. Oh and for radar, the the reader
> should remember where I stopped in a paper.

| Event | Text | Why |
|---|---|---|
| removed, filler | Um | always a filler |
| removed, filler | like | follows "is": "is like way too fast" |
| removed, filler | Uh | always a filler |
| removed, repeat | when I | said twice in a row |
| removed, repeat | the | said twice in a row |

Cleaned:

> So the airmouse scroll is way too fast, it jumps a whole page. It should slow
> down when I pinch. Oh and for radar, the reader should remember where I
> stopped in a paper.

"Oh and" stays: it is not a filler but a sign that a new idea starts, and
[splitting](splitting.md) cuts there.

## Where the code lives

`src/lib/pipeline/clean.ts`. `clean(transcription, corrections)` returns the
cleaned text, the events and the time the stage took.
