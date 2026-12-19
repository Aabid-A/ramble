# The ramble pipeline: local stages and one model call

Status: proposed

A ramble passes through separate stages, each with its own input and output:
transcription (whisper.cpp on the Mac), cleaning, splitting into segments,
repo matching and existing-issue matching (plain code, no model), then exactly
**one** Claude Haiku call that drafts every issue and comment for the ramble,
then speech (macOS `say`). The model also decides between candidate repos, but
only when the code's scores are too close, and inside that same call.

Why: the owner ranked accuracy, speed, few tokens and visible stages as
principles (`PRODUCT.md`), and this is an NLP learning project. Code-first
stages cost no tokens, answer at once when a repo is named plainly, and give
each step a result the stage panel and the hologram can show. The one call
does what code does badly: drafting from messy speech and judging close calls.

Considered: sending the whole transcription to the model (simpler and often
accurate, but it costs tokens on every ramble, hides the steps the owner wants
to learn from and makes the repo pick opaque); and a model call per segment
(more tokens and more latency for no gain over one call with all segments).

Consequences: a change that adds a second model call per ramble, or moves a
code stage into the prompt, needs a new ADR. The model call and the voice each
sit behind one small interface, so a local model or a neural voice can replace
them without touching the stages.
