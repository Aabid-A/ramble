# Transcribe a ramble with whisper.cpp

### Why

Transcription is the first stage and stays on the Mac; its accuracy decides everything after it.

### Acceptance criteria

- [ ] A route takes the browser's recorded audio, converts it to 16 kHz mono WAV with `ffmpeg`, runs `whisper-cli` with the `large-v3-turbo` model and a prompt built from the vocabulary (repo names, glossary terms, nicknames, corrected words), and returns the text with per-word timings.
- [ ] The audio is kept until the ramble is filed or dropped, so "try again" can re-run it.
- [ ] whisper.cpp or its model missing returns the spec's message ("whisper.cpp isn't installed. Run `brew install whisper-cpp`, then reload. Your audio is kept."); the README gains the two setup commands.
- [ ] A recorded 30-second ramble transcribes in a time stated in the PR. If ramble to drafts cannot stay under 8 seconds with `large-v3-turbo`, the PR keeps it (accuracy before fast) and reports the miss with the timings.
- [ ] `docs/learn/transcription.md` explains how whisper turns audio into text (log-mel spectrogram, encoder, decoder, the prompt as a bias) with a Mermaid diagram.

### How it will be proven

Integration test with a fake whisper runner checking the argument array and prompt; a timed run on a recorded ramble in the PR.

### Type

feature

### Difficulty

normal

### Files

src/lib/transcription/, src/app/api/transcribe/, docs/learn/transcription.md, README.md

### Context

GLOSSARY.md: transcription, vocabulary. ADR 0002. Spec: Assumptions (whisper model, ffmpeg).

### Blocked by

01
