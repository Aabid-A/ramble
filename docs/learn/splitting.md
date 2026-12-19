# Splitting: one ramble, several ideas

A ramble often holds more than one idea, about more than one repo. Splitting
cuts the cleaned text into **segments**, one idea each. Each segment becomes
one draft.

## How it decides where to cut

```mermaid
flowchart TD
    T["Cleaned text"] --> S["Split into sentences<br/>at . ? !"]
    S --> P["Split sentences at cues<br/>', also', 'oh and', 'another thing'"]
    P --> L{"For each piece"}
    L --> Q1{"Starts with a cue?"}
    Q1 -- yes --> NEW["Start a new segment"]
    Q1 -- no --> Q2{"Repo at 0.5 or more and 0.2 ahead,<br/>different from this segment's?"}
    Q2 -- yes --> NEW
    Q2 -- no --> JOIN["Join the current segment"]
```

1. **Sentences.** The text is cut after each full stop, question mark or
   exclamation mark.
2. **Cues.** "Also", "oh and", "another thing" and "one more thing" open a new
   idea. At the start of a sentence they always cut. Inside a sentence, "oh
   and" and "another thing" cut anywhere, but "also" cuts only after a comma,
   so "it should also scroll" stays whole. "Also" and "oh and" are dropped from
   the segment's text; "another thing" stays, since it reads as part of the idea.
3. **Repo changes.** Each piece is scored against every repo with the same code
   as [repo matching](repo-matching.md). When one repo scores at least 0.5 and
   leads the next by 0.2, and it differs from the repo of the segment so far, a
   new segment starts. The bar is lower than repo matching's 0.6, so the topic
   changing counts too: "the clutch and the pointer lag" names no repo, but two
   of airmouse's glossary terms give it 0.58. One term alone (0.35) is not
   enough, so "The pointer lags." after a radar idea stays with radar.
4. **Everything else joins.** A sentence with no clear repo ("It jumps a whole
   page.") stays with the sentence before it, so adjacent sentences about the
   same repo stay together.

A segment that only leans towards a repo (a close score, such as "herdr", which
fits two repos) still ends when a different repo is named. An opening with no
repo at all ("Okay, three things.") joins the first idea.

## Worked example

Cleaned text from the fixture rambles:

> Okay three things. Radar, the judge scores should show their reasons. Crowd
> computer, add a heartbeat timeout setting. And the portfolio website, the
> plane should fly slower over the clouds.

| Piece | Clear repo | Decision |
|---|---|---|
| Okay three things. | none | starts segment 1 |
| Radar, the judge scores should show their reasons. | radar | joins: segment 1 has no repo yet, now radar |
| Crowd computer, add a heartbeat timeout setting. | crowd-computer | cut: repo changed |
| And the portfolio website, the plane should fly slower over the clouds. | portfolio-website | cut: repo changed |

Segments:

1. Okay three things. Radar, the judge scores should show their reasons.
2. Crowd computer, add a heartbeat timeout setting.
3. And the portfolio website, the plane should fly slower over the clouds.

## Where the code lives

`src/lib/pipeline/split.ts`. `split(cleaned, candidates, nicknames)` returns the
segments and events for each sentence, each cut and each segment.
