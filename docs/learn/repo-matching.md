# Repo matching: which repo is this segment about?

Each segment is scored against every candidate repo. The scores come from plain
code, so they cost no tokens and arrive at once. Only when the scores are close
does the drafting call help choose, and Ramble asks the owner if the model is
unsure too.

## Kinds of evidence

```mermaid
flowchart LR
    SEG["Segment"] --> W["Words and runs of<br/>up to 5 words"]
    W --> N["Name or nickname<br/>'air mouse' = airmouse"]
    W --> FZ["Spelling<br/>'herder config' ≈ herdr-config"]
    W --> SD["Sound-alike code<br/>'rader' and 'radar' → RDR"]
    W --> SEED["Seed words<br/>'clutch', 'pinch' → airmouse"]
    N --> SUM["Combine:<br/>1 − (1 − w₁)(1 − w₂)…"]
    FZ --> SUM
    SD --> SUM
    SEED --> SUM
    SUM --> TOP["Top three with scores"]
    TOP --> PICK{"Top ≥ 0.6 and<br/>0.2 ahead?"}
    PICK -- yes --> CLEAR["clear: picked"]
    PICK -- no --> CLOSE["close: the drafting<br/>call decides"]
```

| Evidence | Weight | Example |
|---|---|---|
| Exact name, spaces and case ignored | 0.95 | "Air Mouse" → airmouse |
| Nickname from the vocabulary | 0.95 | "the hand thing" → airmouse |
| Near spelling, 80% alike or more | 0.85 × weight of the form × how alike | "herder config" → herdr-config, 0.74 |
| Same sound-alike code | 0.75 × weight of the form | "rader" → radar, 0.71 |
| Name part, such as "portfolio" | 0.65 ÷ repos that share it | "herdr" → herdr-config and herdr-sandbox, 0.33 each |
| Seed word: README title word or glossary term | 0.35 ÷ repos that share it | "clutch" → airmouse, 0.35 |

**Sound-alike codes.** The code keeps the first letter, turns letter groups
that sound the same into one letter (ph → f, ck → k, c before e → s), then drops
vowels, h, w and y and repeated letters. "Airmouse" and "air moose" both become
`ARMS`; "herdr" and "herder" both become `HRDR`. This is the idea behind
Soundex and Metaphone, in a dozen lines.

**Shared and generic words.** A seed word shared by three repos counts a third
as much: it says less about which one. Words every software ramble uses
("issue", "page", "commit") are not counted at all, even when a repo's glossary
defines them.

**Combining.** The weights combine as `1 − (1 − w₁)(1 − w₂)…`. Each extra piece
of evidence raises the score, but by less each time, and it never passes 1.
One seed word gives 0.35, two give 0.58, three give 0.73.

**Focus.** With focus on, a repo outside it counts only when it is named:
seed words point only at repos in focus.

**Clear or close.** The top repo is picked when it scores at least 0.6 and at
least 0.2 more than the next. Otherwise the segment is marked close and goes to
the drafting call with its top three.

## Worked example: two segments, one clear and one close

From the fixture rambles:

> So herdr, I keep losing which pane has the lead agent. And airmouse, the
> scroll should have momentum like a trackpad.

| Segment | 1st | 2nd | 3rd | Result |
|---|---|---|---|---|
| So herdr, I keep losing which pane has the lead agent. | herdr-config 0.33 (name part "herdr" 0.33) | herdr-sandbox 0.33 (name part "herdr" 0.33) | Aabid_Anas_CV 0 | close |
| And airmouse, the scroll should have momentum like a trackpad. | airmouse 0.97 (name 0.95, seed "scroll" 0.35) | Aabid_Anas_CV 0 | code-factory 0 | clear: airmouse |

"Herdr" is half of two repo names, so both score the same and the segment is
close. Ramble asks "herdr-config or herdr-sandbox?" if the model cannot tell
either. Saying "airmouse" scores 0.95 on its own, and "scroll", a term in
airmouse's glossary, adds to it: 1 − (0.05 × 0.65) = 0.97.

## Where the code lives

`src/lib/pipeline/match-repos.ts`. `matchRepos(segments, candidates, nicknames)`
returns, per segment, the top three with their evidence, the picked repo or
null, and `clear` or `close`. The candidates are the watched repos with their
seed words, from `src/lib/repos/`.
