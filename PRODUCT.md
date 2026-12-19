# Product

What this product is for and what it must not become. The owner writes this
file. Agents read it before they plan (`plan`) and hold every diff to it in
review (`review-loop`). They never edit it: a PR that changes it waits for the
owner. Where it is silent, a planner asks instead of guessing, as a "decision
for you" in the plan PR. Keep it to one screen.

Ramble: talk to my GitHub repos and code factory by voice from my laptop.

## Who it's for

Me, for now: one person on one Mac, using my own `gh` login. It keeps me aware
of what my agents have been cooking up when I come back after time away: after
going out, after waking up, sometimes after a day or more. Others may clone it
for themselves later, so each person's data stays on their own machine.

## The problem

- **Catching up is slow.** To see where a repo stands and what is left, I open
  each one on GitHub. I want a summary of what my agents worked on, so my time
  goes where it is needed.
- **Ideas get lost.** Dictating is easier than typing, takes less
  concentration and works when I'm out and about. I want to ramble and have it
  land as issues in the right repo, often several repos in one go.
- **Words cost tokens.** What I say should reach a model in as few tokens as
  possible.
- **I want to learn NLP.** This is my NLP project: seeing how a ramble is
  broken down, segmented and allocated is part of the point.

## Goals

| Goal | Metric | Target |
|---|---|---|
| Right repo | Share of segments filed to the repo Ramble picked, with no change by me | 95% or more |
| Right draft | Share of drafts filed without a redo | 85% or more |
| Catch up quickly | Time from opening Ramble to the first update line | under 5 s |
| Ramble to drafts | Time from the stop tap to drafts, for a 30-second ramble | under 8 s |
| Few tokens | Median model tokens per ramble, in plus out | under 1,500 |

Every number is worked out from Ramble's local history and shown in its stats
line.

## Non-goals

1. Ramble does not write code. It files issues, reports and passes on my
   steering; agents build.
2. No cloud hosting. Audio, transcriptions and history stay on my Mac. The
   model sees only a ramble's cleaned text plus the GitHub text a draft or a
   "tell me more" needs (repo descriptions, an issue title, a PR's summary).
3. Nothing changes on GitHub without my spoken yes.
4. No always-on microphone: no wake word, no listening without a tap.
5. No merging pull requests or deleting anything by voice.

## Principles

1. **Easy before clever.** I speak and it works, with little concentration.
2. **Accurate before fast.** A wrong draft costs me more time than a slow one.
   When unsure, Ramble asks instead of guessing.
3. **Fast before feature-rich.** Quick to respond, quick to pick the repo.
4. **Few tokens.** Local first; at most one small-model call per ramble.
5. **Every NLP stage can be seen.** Each stage's input and output can be
   inspected, and explained with a diagram.

## Voice

I speak to Ramble and it speaks back. Words: **ramble**, **update**, **repo**,
**issue**, **draft**, **segment**, **stage**; the update's parts are **Needs
you**, **In flight** and **Done** (see `GLOSSARY.md`). Ramble's sentences are
short and the same shape every time, so I know at a glance what needs action.

- A button: "Start a ramble".
- Success: "Filed 2 issues: airmouse #31, radar #12."
- Error with a way out: "Couldn't reach GitHub. Your drafts are kept. Say
  'file them' to try again."

When work is at risk (filing, replying, approving) Ramble reads back what it
will do and waits for my yes.

## What good looks like

A clean, easy UI with one cinematic lead: the voice visual, which turns into a
hologram of the stages (an Iron Man-style idea, in Ramble's own colours) so I
can watch a ramble get segmented and allocated. Speed and efficiency: no
wasted tokens. I engage with my projects by voice, and Ramble works alongside
Herdr, where I deploy my agents.

## Open questions

None open. Settled in the grill session on issue #8. Later work (phone over
Tailscale, scheduled updates, starting Herdr agents, training on the history)
is listed in `docs/plans/8-ramble/spec.md`.
