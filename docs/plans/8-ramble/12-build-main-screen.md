# Build the main screen: talk, hear the update, review drafts

### Why

This is where the owner uses Ramble; it joins the update, the ramble flow and the read-backs into one screen, with the rendered still holding the lead's place until the live visual lands.

### Acceptance criteria

- [ ] "Default: count line and the repo strip … 'Start a ramble' and 'Play update' are the two actions. Keyboard: Space toggles talking, U plays the update, Esc stops speech."
- [ ] Journey 1: the update gathers on open ("Checking 14 repos…"), plays item by item through the speech route, and ends with "That's everything since {time}."
- [ ] Journeys 2 and 3: tapping Space or clicking the voice visual during speech stops it and listens; read-backs are spoken and shown; a spoken "yes" files or sends, and filed drafts become links. "File drafts" plays the read-back and listens; no button writes to GitHub by itself.
- [ ] Recording is tap to start, tap to stop (Space or clicking the voice visual), with a 30-second silence guard; the listening state is visible where the owner acts.
- [ ] Every error and empty state in the spec's States and Copy appears with its exact words.
- [ ] The repo strip shows watched repos and focus; the stats line shows the five goal numbers as one small mono line; the stage panel is collapsed by default.
- [ ] Works at 375 px with no sideways scroll; every action is reachable by keyboard and focus returns after a read-back.
- [ ] Matches the chosen direction (needs you)

### How it will be proven

End-to-end test in `tests/e2e/` with fake microphone audio and fakes for `gh`, whisper, `say` and the model: ramble → read-back → yes → links; play update → revise → "Sent."; whisper missing. Screenshots at 375 and 1280 px; `scripts/ui-check.sh` passing.

### Type

ui

### Surfaces

Main screen

### Difficulty

hard

### Files

src/app/page.tsx, src/app/_components/main/, tests/e2e/main-screen.spec.ts, ui.config.json

### Context

Spec: Experience (all of Main screen and Spoken exchange). STYLE.md Ramble section. The directions PR's chosen option. Delete the losing option from `design-references/directions/`.

### Blocked by

11, 02, 03, 08, 10, #7
