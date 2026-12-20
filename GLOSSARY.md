# Ramble

Ramble lets the owner talk to their GitHub repos and code factory by voice from
their laptop. A spoken ramble becomes issues in the right repo, and a spoken
update reports on repos and factory agents.

## Speaking to Ramble

**Ramble**:
One stretch of the owner speaking to Ramble, from the tap that starts it to the
tap that stops it, which Ramble turns into drafts. Capitalised, Ramble is the
product; lowercase, a ramble is what the owner says.
_Avoid_: recording, voice note, memo, dictation

**Transcription**:
The text made from the audio of a ramble or of a spoken answer to an update.
_Avoid_: transcript, speech-to-text, STT

**Live text**:
The words of a ramble or answer shown under the voice visual while the owner is
still speaking, made about once a second from the audio so far by a small, fast
model. Only the transcription made when listening stops is used.
_Avoid_: captions, partial transcript, interim results. (The code file
`src/lib/transcription/partial.ts` keeps the name issue #72 gave it; its code and
every word the owner sees say live text.)

**Segment**:
A piece of one ramble about one thing, split off at a sentence break or where a
different repo is named. Each segment is matched to a repo and becomes part of
one draft.
_Avoid_: chunk, part, utterance

**Stage**:
One step a ramble passes through, with its own input and output: transcription,
cleaning, splitting, repo matching, issue matching, drafting, speech.
_Avoid_: step, phase, layer

**Stage panel**:
The plain-text view of each stage's input, output, token count and timing for
the last ramble.
_Avoid_: debug panel, inspector, log

**Draft**:
A new issue or a comment on an existing issue that Ramble wrote from a ramble
and that waits for the owner's yes before it is filed.
_Avoid_: suggestion, proposal, preview

**Vocabulary**:
The owner's words Ramble has learned: repo names and glossary terms seeded from
the repos, corrections (heard → meant) and nicknames for repos. Kept on the
owner's machine.
_Avoid_: dictionary, custom words, aliases

**History**:
Ramble's local record of past rambles: audio, every stage's output and what the
owner did with each draft. The goal numbers and later training come from it.
_Avoid_: log, dataset (in copy), recordings

**Update**:
A spoken report from Ramble on the owner's watched repos and factory agents,
covering everything since the last update the owner heard, which the owner can
answer by voice. It has three parts, in order: **Needs you**, **In flight** and
**Done**.
_Avoid_: digest (the factory's written daily summary, a different thing),
briefing, status report

## GitHub

**Repo**:
A GitHub repository the owner's `gh` login can reach. Ramble works with any
repo; a repo that uses the factory gets extra features.
_Avoid_: repository (in copy), project

**Watched repo**:
A repo the update covers and repo matching ranks first: one pushed to in the
last 30 days, or pinned, and not muted. **Pin** adds a repo to the watched
repos; **mute** removes one.
_Avoid_: active repo, followed repo, starred repo

**Focus**:
A setting that narrows the update and repo matching to repos the owner chose.
A repo named aloud is still reached outside focus.
_Avoid_: filter, workspace, scope

**Issue**:
A GitHub issue in a repo; what Ramble files from a draft. Ramble's issues use
the factory's Idea sections (Problem, Wanted outcome, Limits) in every repo.
_Avoid_: ticket, todo, card

## Code factory

**Factory**:
The code factory: the skills, labels, checks and GitHub Actions that take an
issue in a repo to a merged pull request using agents. A repo uses the factory
when the factory is installed in it.
_Avoid_: pipeline, bot, CI

**Factory agent**:
A coding agent working one issue through the factory, on its own branch and
pull request, or running in Herdr on the owner's Mac. Ramble reports on factory
agents in an update.
_Avoid_: bot, worker (the factory's own docs say "factory worker" for the same
thing)
