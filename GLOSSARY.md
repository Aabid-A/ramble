# Ramble

Ramble lets the owner talk to their GitHub repos and code factory by voice from
their laptop. A spoken ramble becomes issues in the right repo, and a spoken
update reports on repos and factory agents.

Terms marked **Open** depend on a question PRODUCT.md has not settled yet. The
definition says what is known; the open part is left for the owner.

## Speaking to Ramble

**Ramble**:
One stretch of the owner speaking to Ramble, which Ramble turns into issues.
Capitalised, Ramble is the product; lowercase, a ramble is what the owner says.
_Avoid_: recording, voice note, memo, dictation

**Transcription**:
The text made from the audio of a ramble or of a spoken answer to an update.
_Avoid_: transcript, speech-to-text, STT

**Update**:
A spoken report from Ramble on the owner's repos and factory agents, which the
owner can answer by voice.
**Open**: what an update covers and how the owner answers it.
_Avoid_: digest (the factory's written daily summary, a different thing),
briefing, status report

## GitHub

**Repo**:
A GitHub repository the owner's `gh` login can reach. Ramble works with any
repo; a repo that uses the factory gets extra features.
**Open**: how Ramble picks the repo for a ramble.
_Avoid_: repository (in copy), project

**Issue**:
A GitHub issue in a repo; what Ramble writes from a ramble.
**Open**: the issue schema, that is which title, sections and labels Ramble
fills in.
_Avoid_: ticket, todo, card

## Code factory

**Factory**:
The code factory: the skills, labels, checks and GitHub Actions that take an
issue in a repo to a merged pull request using agents. A repo uses the factory
when the factory is installed in it.
_Avoid_: pipeline, bot, CI

**Factory agent**:
A coding agent working one issue through the factory, on its own branch and
pull request. Ramble reports on factory agents in an update.
_Avoid_: bot, worker (the factory's own docs say "factory worker" for the same
thing)
