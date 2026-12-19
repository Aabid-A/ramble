# Build the live voice visual

### Why

The voice visual is the main screen's lead: it shows at a glance whether Ramble is listening, thinking or speaking.

### Acceptance criteria

- [ ] Real-time WebGL particles on a signed-distance shape, stirred by the microphone's level while listening and by Ramble's speech audio while speaking, healing back to near-still in silence; the camera drifts slightly toward the pointer.
- [ ] Distinct forms for idle, listening, thinking and speaking that read at a glance. Clicking the visual starts and stops a ramble, the same as Space, and it is a keyboard-focusable control with an accessible name.
- [ ] The rendered still holds the scene's place from first paint, under reduced motion, and wherever WebGL cannot run.
- [ ] One WebGL context; inside the scene budgets in `tests/ui/budgets.json`; can be paused.
- [ ] Matches the chosen direction (needs you)

### How it will be proven

`scripts/ui-check.sh` scene, motion and weight results; labeled frames of each state in the PR; the `design-review` scorecard.

### Type

ui

### Surfaces

Main screen

### Difficulty

hard

### Files

src/app/_components/voice-visual/, public/voice-visual/

### Context

STYLE.md Ramble section (axon particles, gaze camera, film grain, rendered still). `ui-design/3d.md`, `ui-design/motion.md`. The directions PR's chosen option.

### Blocked by

11, 12
