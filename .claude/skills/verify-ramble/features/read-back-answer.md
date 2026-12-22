# Answering a read-back

After "File them?" (drafts) or "Send?" (a reply), the owner says yes or no.

## Sub-features
- `yes`: a whole natural yes ("go ahead", "yeah, you can add this") files or sends.
- `no`: a natural no ("nah", "leave it") writes nothing.
- `yes-with-more`: "okay wait", "yes, but …" write nothing; Ramble says "Nothing filed yet. …" or "Nothing sent yet. …" and the question stays open.

## Driving it
- Unit: `src/lib/commands/answer.test.ts` holds the phrase table.
- Real app: launch with a temporary `HOME` holding `.ramble/pending-ramble.json` (phase `readback`) and a fake `gh` first on `PATH`, then POST `{"text": "..."}` to `/api/rambles` and count the fake's calls.
- Page: the reply read-back is driven in `tests/e2e/main-screen.spec.ts` with a faked whisper.

## Human-only
- Whether real speech is transcribed as these words.
