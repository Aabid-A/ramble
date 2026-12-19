# Drafting: the one model call

Everything before drafting is plain code. Drafting is the one job that needs a
model: turning messy speech into a clear issue, and settling the few repo
choices the code could not.

```mermaid
flowchart TD
    SEG["Cleaned segments<br/>with repo and issue matches"] --> CLEAR{"Every segment has a<br/>clear repo?"}
    CLEAR -- "yes" --> REQ
    CLEAR -- "no: close call" --> TOP["Add the top three<br/>close repos, one line each"]
    TOP --> REQ["One request to Haiku 5.5<br/>effort low, JSON schema"]
    REQ --> JSON["JSON reply"]
    JSON --> CHECK{"Matches the schema and<br/>names only what was sent?"}
    CHECK -- yes --> DRAFTS["Up to 5 drafts,<br/>token counts"]
    CHECK -- no --> FAIL["'Drafting failed...'<br/>segments kept"]
    DRAFTS --> UNSURE{"A draft has<br/>no repo?"}
    UNSURE -- yes --> ASK["Ramble asks which repo"]
```

## What is sent

One request per ramble, holding only:

- the cleaned segments, each with its number;
- for each segment, its repo when the code found a clear winner, or its three
  closest repos when it did not, each with a one-line description;
- the number and title of the open issue a segment matched, if any;
- a short fixed instruction.

No audio, no raw transcription with its fillers and stutters, and no repo that
no segment named or came close to. Tokens cost money and time, and the owner
sees the count for every ramble in the stage panel. The acceptance bar is under
1,500 tokens for a 30-second ramble about three repos.

## Why only close calls reach the model

Repo matching scores each segment in code. A clear winner (score at least 0.6
and 0.2 ahead of the next) is not the model's to decide: it is given as fact.
Only a close segment hands the model its top three, so the model is judging a
real doubt, not redoing work the code did well. If the model is unsure too, the
draft comes back with no repo and a list of options, and Ramble asks.

## Structured output

The request carries a JSON schema (`output_config.format`). The model's reply is
constrained to it, so Ramble reads fields instead of guessing at prose. Each
draft has:

| Field | Meaning |
|---|---|
| `repo` | `owner/name`, or null when unsure |
| `commentOnIssue` | an issue number, or null for a new issue |
| `title`, `problem`, `wanted` | the issue text |
| `limits` | constraints the owner stated; empty when none |
| `segmentIds` | which segments were merged into this draft |
| `unsure` | the repos to ask about when `repo` is null |

The schema cannot say "at most 5 drafts" or "only these repos", so the code
checks the reply anyway: a repo, issue number or segment number that was never
sent makes the whole reply a failure rather than a wrong draft.

## When it fails

No key: "No Anthropic key. Add it to `~/.ramble/anthropic-key`, then say 'try
again'. Your ramble is kept." Any failed call or bad reply: "Drafting failed.
Your ramble and its segments are kept. Say 'try again'." Either way the
segments come back with the error, so "try again" needs no new speaking.

## The same client, two more jobs

"Redo 2: make it a new issue" sends that draft's segments and the owner's words
through the same call and replaces one draft. "Tell me more" on an update item
sends its title, description and diff summary and gets back a few spoken
sentences. Nothing else calls the model (ADR 0002).
