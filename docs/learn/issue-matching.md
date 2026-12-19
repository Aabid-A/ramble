# Issue matching: is this about an issue that already exists?

Once a segment has a repo, Ramble checks whether it is about one of that repo's
open issues. If it is, the draft becomes a comment on that issue instead of a
new issue, and factory agents working on it read it as steering.

## How a match is found

```mermaid
flowchart TD
    SEG["Segment and its repo"] --> NUM{"Says an issue number<br/>'issue 12', 'issue forty seven', '#12'?"}
    NUM -- "yes, and it is open" --> HIT["Match: by number"]
    NUM -- "no, or not open" --> T["Compare with each<br/>open issue title"]
    T --> SC["Score = title words said<br/>÷ title words"]
    SC --> STRONG{"Score ≥ 0.7 and<br/>2 or more words shared?"}
    STRONG -- yes --> HIT2["Match: by title"]
    STRONG -- no --> NONE["No match: a new issue"]
```

1. **Spoken numbers.** "Issue 146", "issue number twelve", "issue forty seven"
   and "#12" are read as numbers. A number that is an open issue in the
   segment's repo is a match. A number that is not open there is reported and
   ignored.
2. **Titles.** Each open issue title is reduced to the words that tell it apart:
   no small words ("the", "with"), no words that start many titles ("add",
   "fix", "spec"), and not the repo's own name. Plurals and "-ing" endings are
   trimmed, so "papers" meets "paper". The score is the share of those title
   words the segment says.
3. **Strong only.** A title match counts when the segment says at least 70% of
   the title's words, and at least two of them. Two words out of three is not
   enough: "the reader should remember where I stopped in a paper" shares
   "reader" and "paper" with "Learn from papers in the reader", but it is a
   different idea. A missed match costs a new issue; a wrong one puts the idea
   on the wrong thread.

The top three titles and their scores are reported either way, so the stage
panel shows the near misses too.

## Worked example

Two segments from one fixture ramble about radar, whose open issues include
#146 "Export a paper with its marks as a PDF" and #145 "Highlight selected text
in a PDF":

| Segment | Best title | Words shared | Score | Result |
|---|---|---|---|---|
| Radar, the PDF highlighter should snap to whole words. | #146 and #145, tied | pdf | 0.25 | none: a new issue |
| Radar should let me export the marks as a PDF. | #146 | export, mark, pdf (of export, paper, mark, pdf) | 0.75 | #146, by title |

And by number: "Okay radar, issue 146, the export should keep the highlighter
colours." matches #146 because 146 is open in radar.

## Where the code lives

`src/lib/pipeline/match-issues.ts`. `matchIssues(segments, repoMatches,
openIssues)` searches the picked repo, or, for a close segment, every repo tied
at the top score. A number open in two tied repos matches neither. It returns
the matched issue with its repo, or null, the reason and the top three titles.
Spoken numbers are read by `src/lib/spoken-numbers.ts`, which command parsing
uses too.
