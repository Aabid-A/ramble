# Run a ramble end to end and file drafts after a yes

### Why

This joins the stages into one ramble flow and makes the only path to GitHub go through a confirmed read-back.

### Acceptance criteria

- [ ] A ramble route runs transcription, cleaning, splitting, matching and drafting in order and returns each stage's output, timing and events as they finish (streamed), then the read-back ("{k} drafts: … File them?").
- [ ] An `unsure` draft asks "{A} or {B}?" first; the answer is saved as a correction or nickname.
- [ ] Issue bodies follow the spec's format: Problem, Wanted outcome, Limits, a collapsed "From a ramble" section with the cleaned words; `idea` label and the unticked "Direction is set" line only in factory repos; no labels created. A comment draft posts the same content as a comment.
- [ ] "yes", "file N and M", "drop N" and "redo N: …" work; the filing function takes a confirmed read-back as a required argument, so no code path writes without one.
- [ ] Partial failure reports "Filed 2 of 3 …" and keeps the failed draft for "file them".
- [ ] Drafts survive a reload until filed or dropped.

### How it will be proven

Integration test with fake whisper, model and `gh` recording argument arrays: one three-repo ramble → read-back → yes → two `gh issue create` and one `gh issue comment` calls with the expected bodies.

### Type

feature

### Difficulty

normal

### Files

src/lib/filing/, src/lib/rambles/, src/app/api/rambles/

### Context

GLOSSARY.md: ramble, draft, issue, factory. Spec: Journeys 3 and 4, Decisions → Filing and replies, Copy. Factory Idea form: `.github/ISSUE_TEMPLATE/idea.yml`.

### Blocked by

04, 06, 07
