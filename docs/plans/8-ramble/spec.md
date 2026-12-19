# Ramble v1: hear the update, ramble ideas into issues

Surface: web, voice

## Problem

The owner runs factory agents across about 14 active repos. After going out,
waking up or a day away, catching up means opening each repo on GitHub to see
what was built and what waits for them. Ideas come while they are away from the
keyboard and get lost, because filing one means opening GitHub, picking the
repo and writing it out. They also want to learn NLP by building this.

## Solution

A local page on the Mac. Opening it gathers the **update** for the watched
repos and the Herdr agents on the Mac, ready to play in three parts: **Needs
you**, **In flight**, **Done**. The owner answers by voice: move through it,
reply, send `/revise`, answer a decision, unblock or approve, each read back and
confirmed. Tapping Space starts a **ramble**; tapping again stops it. Ramble
transcribes it locally, cleans it, splits it into **segments**, matches each to
a repo and, where one fits, to an open issue, then makes one Haiku call that
writes the **drafts**. The voice visual turns into a hologram of those stages
while they run. Ramble reads the drafts back and files them on the owner's yes.
Every stage's input and output can be opened as text, and a How it works view
explains each stage with a diagram, using the last ramble as the example.

## User stories

1. As the owner back from time away, I want one spoken summary of what needs me, what is in flight and what is done, so that I spend my time where it is needed.
2. As the owner, I want to answer an update item by voice (reply, revise, pick a decision option, unblock, approve), so that agents get my steering without me opening GitHub.
3. As the owner, I want to ramble about several repos in one go and get one draft per idea in the right repo, so that ideas are not lost.
4. As the owner, I want a segment about an existing issue to become a comment on it, so that Herdr leads read it as steering.
5. As the owner, I want to hear what Ramble will file and say yes, drop or redo, so that a mishearing never reaches GitHub.
6. As the owner, I want to correct a misheard word once and have Ramble remember it, so that it gets familiar with my voice.
7. As the owner, I want to see each stage's input and output, and a diagram of how it works, so that I learn what goes into NLP.
8. As the owner, I want the goal numbers worked out from my own history, so that I can see whether Ramble is accurate.

## Experience

### Journeys

1. **Catch up.** The owner opens `localhost:3000`. The update starts gathering at once; the count line appears ("Since 07:40 yesterday: 3 need you, 2 in flight, 7 done"). They press Space or "Play update". Ramble reads **Needs you** item by item, numbered, then **In flight**, then **Done** (counts only when the update would run past about a minute; the full list stays on screen). They know they are done when Ramble says "That's everything since 07:40 yesterday." and the count line reads "Heard".
2. **Answer an item.** While an item plays, the owner taps Space and speaks: "revise: make the sweep slower". Ramble stops speaking, transcribes and reads back "Revise on radar PR 14: make the sweep slower. Send?". They tap and say "yes". Ramble posts the `/revise` comment, says "Sent." and goes on to the next item. "No" or "cancel" drops it; "redo: …" replaces the words.
3. **Ramble ideas.** The owner taps Space (or the visual) and the visual turns orange: "Listening". They talk, pausing and stuttering freely, and tap again. The visual becomes the hologram: filler falls away, the text splits into segments, each repo name lights up with its score bar, segments fly to their repo and form draft cards. The review panel opens and Ramble says "3 drafts: 2 for airmouse, 1 for radar. File them?". They say "yes", "file 1 and 3", "drop 2" or "redo 2: …". Ramble files, says "Filed 3: airmouse #31 and #32, radar comment on #12." and each card links to GitHub.
4. **Unsure repo.** When code scores are close and the model is unsure too, Ramble asks "Minaara landing page or portfolio website?" before reading drafts back. The owner answers by name or number. The answer is saved to the vocabulary.
5. **Correct a word.** "No, I said herdr" (or editing the word in the stage panel) re-runs the stages from cleaning, saves heard → meant, and the stage panel marks the correction as applied next time.
6. **Learn a stage.** In the stage panel, the owner opens a stage and chooses "How it works". The How it works view shows that stage's diagram, a short explanation and the last ramble flowing through it (for repo matching: the words, their sound-alike codes and the score sum per repo). Esc or "Back to Ramble" returns to the main screen with the panel still open.
7. **Change what is watched.** "Watch radar", "stop watching the CV", "focus on airmouse and radar", "focus off", "call airmouse the hand thing". Ramble saves at once and says what changed ("Watching radar."); local settings need no yes, only GitHub writes and deleting history do. The repo strip on screen shows watched repos and marks focus.

### Surfaces

| Name | Kind | Job | Lead | New or existing |
|---|---|---|---|---|
| Main screen | web | Hear the update, ramble, review drafts, see the stages and the repo strip | Voice visual: real-time WebGL particles that react to voice and turn into the stage hologram | new |
| How it works | web | Learn one stage from its diagram, with the last ramble as the worked example | none | new |
| Spoken exchange | voice | Hear the update and read-backs; answer, confirm and give commands by voice | none | new |

### States

**Main screen**
- Default: count line and the repo strip; the voice visual idles near-still; "Start a ramble" and "Play update" are the two actions. Keyboard: Space toggles talking, U plays the update, Esc stops speech.
- Loading: the update gathers on open; the count line reads "Checking 14 repos…" and fills in per part as results arrive. The visual is usable at once. A ramble in progress shows the hologram per stage as each finishes; nothing waits on an animation.
- Empty: no watched repos ("No repos pushed to in the last 30 days. Say 'watch' and a repo name.") or nothing new ("Nothing new since 07:40 yesterday."). No history yet: the stage panel says "Your first ramble's stages show up here."
- Error: `gh` missing or signed out, whisper.cpp or its model missing, no microphone permission, no Anthropic key, model call failed, GitHub write failed. Each names what happened to the work and the next step (see Copy). A failure in one repo's fetch shows that repo as "Couldn't check radar" and keeps the rest.
- Success: filed drafts turn into links ("airmouse #31"); a sent reply shows "Sent" on its item.
- Stressed: 5 drafts (the cap; a sixth idea gets "I kept 5 drafts. Say the rest again after filing.") the review panel scrolls; 40+ update items: Done and In flight collapse to counts with the list on screen; a 5-minute ramble is accepted (the 30-second silence guard only ends a forgotten tap); long repo names truncate in the strip with the full name on hover and focus; slow GitHub: per-repo results arrive as they finish.
- Reduced motion: the rendered still replaces the voice visual and the hologram; stage results appear as text in the stage panel.

**How it works**
- Default: stage list on the left, the chosen stage's diagram and explanation, then "Your last ramble" with the real values.
- Loading: cannot be slow: it reads the last ramble from local history.
- Empty: no ramble yet: the diagram shows a built-in sample ramble labelled "Sample".
- Error: history off or the last ramble forgotten: "History is off, so this uses a sample." with the sample.
- Success: not applicable; it is read-only.
- Stressed: a ramble with 5 segments and 14 candidate repos shows the top 3 per segment with "Show all".

**Spoken exchange**
- Default: Ramble speaks only when asked (Play update, a read-back, a question, a result).
- Loading: while stages run, it stays silent; the hologram shows progress.
- Empty: a tap with no speech: "I didn't catch anything." and back to idle.
- Error: an unrecognised command during the update: "I didn't get that. Say next, repeat, or reply." Whisper failure: "I couldn't transcribe that. Your audio is kept; say 'try again'."
- Success: one short confirmation ("Sent.", "Filed 3.", "Watching radar.").
- Stressed: the owner talks over Ramble: tapping Space always stops Ramble's speech first and starts listening.

### Copy

Spoken (templates; same shape every time):
- Count line: "Since {time}: {n} need you, {n} in flight, {n} done."
- Needs you item: "{n}. {repo}: PR {number}, '{title}', is waiting for your review." / "{repo}: issue {number}, '{title}', needs you." / "{repo}: plan PR {number} has {k} decisions for you." / "{repo}: CI is failing on main." / "{repo}: a Herdr agent is blocked on '{where}'."
- In flight: "{repo}: an agent is working on issue {number}, '{title}'."
- Done: "{repo}: merged '{title}'." / closed issues by title.
- End: "That's everything since {time}."
- Read-backs: "Revise on {repo} PR {n}: {words}. Send?" / "Reply on {repo} issue {n}: {words}. Send?" / "Pick option {X} for '{question}' on {repo} PR {n}. Send?" / "Unblock {repo} issue {n}: {words}. Send?" / "Approve {repo} PR {n}, '{title}'. Send?" / "{k} drafts: {per-repo counts}. File them?"
- Results: "Sent." / "Filed {k}: {repo #n, …}." / "Watching {repo}." / "Focus on {repos}." / "Got it: {heard} means {meant}."

On screen:
- Actions: "Start a ramble" (while listening: "Stop and draft"), "Play update" (while playing: "Stop"), "File drafts", "Drop", "Redo", "How it works", "Back to Ramble". "File drafts" plays the spoken read-back and listens for the yes; no button writes to GitHub by itself.
- States: "Listening", "Transcribing", "Splitting", "Matching repos", "Drafting", "Ready to file".
- Errors (what happened to the work, then the next step):
  - "GitHub CLI isn't signed in. Run `gh auth login` in a terminal, then reload."
  - "whisper.cpp isn't installed. Run `brew install whisper-cpp`, then reload. Your audio is kept."
  - "Ramble can't hear you. Allow the microphone for localhost in your browser settings."
  - "No Anthropic key. Add it to `~/.ramble/anthropic-key`, then say 'try again'. Your ramble is kept."
  - "Drafting failed. Your ramble and its segments are kept. Say 'try again'."
  - "Couldn't reach GitHub. Your drafts are kept. Say 'file them' to try again."
  - "Filed 2 of 3. Radar didn't go through: {reason}. Say 'file them' to retry radar."

### Navigation

One page plus the How it works view at its own route. The main screen is the
home route. "How it works" from a stage opens the view on that stage; "Back to
Ramble", Esc or browser back returns to the main screen with the stage panel
open and the drafts untouched. During the update, "stop" or Esc stops speech and
keeps the place; "Play update" resumes from the current item. Cancelling a
read-back ("no", "cancel", or Esc) changes nothing on GitHub. Drafts stay in the
review panel until filed or dropped, including across a reload (kept in local
history). There is no undo after filing in v1: the read-back is the guard.

## Direction

Settled with the owner in the grill session on #8 (comment `issuecomment-7870935387`); the owner's ticks on this PR make it final.
- Who: the owner alone for now; data per person in `~/.ramble/`, so others can clone it later.
- Where: laptop only, local web app (ADR 0001). The layout works at phone width, and nothing assumes the browser runs on the same machine, ready for phone access over Tailscale later.
- Principles: easy, accurate, fast, few tokens, stages visible, in that order.
- Stage visual: the voice visual turns into the stage hologram; one lead, orange accent; the animation keeps pace with real stages and is never padded. A separate Lab screen is later.
- Update: on demand, gathered at page open, since the last update heard; Needs you, In flight, Done; template-worded with zero tokens; "tell me more" makes one model call for that item.
- Watched repos: pushed to in 30 days, plus pins, minus mutes; focus narrows the update and matching; a repo named aloud is reached regardless.
- Answering: next, repeat, stop, tell me more, reply, revise, decision option, unblock, approve. No merging, closing or deleting by voice.
- Herdr: read only through `hc`; blocked agents under Needs you, working ones under In flight.
- Talking: tap to start, tap to stop; a 30-second silence guard only for a forgotten tap.
- Repo matching: code first; the model only when scores are close, inside the one drafting call; Ramble asks if the model is unsure too.
- Issue format: the factory's Idea sections in every repo; `idea` label and the unticked Direction box only in factory repos; a collapsed "From a ramble" section; no labels created.
- Several ideas: split into up to 5 drafts across repos in the one call; a segment about an existing open issue becomes a comment on it.
- Confirmation: every GitHub write waits for a spoken yes after a read-back.
- Vocabulary: seeded from repos into whisper's prompt, corrections, nicknames; in `~/.ramble/vocabulary.json`.
- History: kept locally from day one, compressed; toggle off; "forget that". Training is later.
- Model: Claude Haiku 5.5, effort low, behind one interface. Voice: macOS `say`, behind one interface.
- Learning: `docs/learn/` page with a Mermaid diagram per stage, plus the How it works view with the owner's own last ramble.

## Decisions

- **Local store**: `~/.ramble/` holds `settings.json` (pins, mutes, focus, history on or off, time of the last update heard), `vocabulary.json`, `anthropic-key` (read once at startup; `ANTHROPIC_API_KEY` wins if set) and `history/`. One module reads and writes it; nothing else touches the folder.
- **Repos**: lists the owner's repos through `gh`, works out watched repos and focus, detects factory repos (a `factory.json` at the root) and keeps each repo's one-line description, README title words and glossary terms for matching and the whisper prompt. Cached for the session, refreshed on page open.
- **Update**: per watched repo, one `gh` GraphQL query for open PRs (review requested, agent branch, plan PRs with unticked "Decisions for you"), issues labelled `needs-human` or `in-progress`, PRs merged and issues closed since the last heard time, and the default branch's latest check status. Herdr: `hc ls --json`, mapped to a repo by `cwd` (repo checkout or `~/.herdr/worktrees/<repo>/`). Output is a typed list of items in three parts; templates turn items into sentences.
- **Speech**: `say` renders a sentence to audio on the Mac; the page plays it through Web Audio, which drives the voice visual. Sentences render one at a time so the first plays while the next renders.
- **Transcription**: the page records with MediaRecorder; the server converts to 16 kHz mono WAV with `ffmpeg` and runs `whisper-cli` with the vocabulary prompt. Returns text and per-word timings.
- **Stages** (each a pure function returning its output, timing and, for the hologram, the events to show): cleaning (fillers, stutters, repeats, vocabulary corrections), splitting (sentence breaks, repo-name shifts, "also", "oh and", "another thing"), repo matching (scores per segment), issue matching (open issue titles and spoken numbers in the matched repo).
- **Drafting**: one interface, `draft(segments, candidates) → drafts`. The Haiku implementation sends one request with structured JSON output: per draft, the repo, new issue or comment on issue N, title, Problem, Wanted outcome, Limits, and `unsure` with the candidate repos when it cannot pick. "Tell me more" and "redo" use the same client.
- **Commands**: a small grammar recognises command transcriptions (update navigation, replies, confirmations, watch, mute, focus, nickname, correction, forget, history off, try again) before anything is treated as a ramble. No model.
- **Filing and replies**: build the issue body from a draft; `gh issue create`, `gh issue comment`, `gh pr comment`, `gh pr review --approve`, `gh issue edit` for `needs-human` → `ready`, and a PR body edit that ticks one option under "Decisions for you". Every write takes a confirmed read-back as input; there is no code path that writes without one.
- **History and stats**: one JSON line per ramble (stage outputs, timings, tokens, drafts, the owner's yes, drop, redo, repo changes) plus its audio as Opus. Stats compute the five PRODUCT.md goal numbers.
- **Main screen and How it works**: Next.js App Router pages; the voice visual is one client component owning the single WebGL context; the stage panel and review panel read the ramble state from one client store.

## Assumptions

- Whisper model: `large-v3-turbo` (quantised), not a smaller one: accuracy comes before speed, and on Apple silicon it should still transcribe 30 seconds in about 2 seconds. Task 04 measures it; if ramble to drafts misses 8 seconds, it keeps the model and reports the miss rather than trading accuracy for speed.
- `ffmpeg` (already installed) converts browser audio for whisper and history audio to Opus: whisper.cpp reads WAV, and browsers record WebM/Opus.
- The first update line is measured from page open to the count line on screen and the update ready to play: browsers block sound until a tap, so the play itself needs one.
- "Clear winner" in repo matching: top score at least 0.6 and at least 0.2 ahead of the next; tuned later from history.
- Herdr statuses: `blocked` and `error` go under Needs you, `working` under In flight; `idle` and `done` are left out.
- A repo is a factory repo when `factory.json` exists at its root.
- Since the last update heard: the time is saved when the update finishes playing or the owner says "that's enough"; the first ever update covers the last 24 hours.
- Spoken commands are matched by code, so a ramble that happens to start with "next" is read as a command; saying "ramble:" first forces a ramble. Rare, and it saves a model call.
- End-to-end tests run against fakes for `gh`, whisper, `say`, `hc` and the model (an env flag selects them) and a recorded audio file as the microphone, so CI needs none of them.
- PRODUCT.md's Voice examples ("Start a ramble", the success and error lines) are the planner's wording built from the owner's answers, not the owner's own; the owner edits them in this PR if they read wrong.
- Components live under `src/app/_components/`, a private App Router folder, since ARCHITECTURE.md names no component folder yet; end-to-end tests live in `tests/e2e/`.

## Success measure

Goal: Right repo (PRODUCT.md)
Metric: share of segments filed to the repo Ramble picked with no change by the owner, target 95% or more, read from the stats line on the main screen (computed from `~/.ramble/history/`).

## Testing

- **Stages** (unit): recorded transcriptions under fixtures, with the expected cleaned text, segments, repo scores and issue matches. These are the accuracy tests: each misallocation found later becomes a fixture.
- **Update** (unit plus integration): recorded `gh` GraphQL responses and `hc ls --json` output → items in the right parts and the exact sentences in Copy.
- **Commands** (unit): every phrase in Copy and Journeys parses to the right command; near-misses do not.
- **Drafting** (integration): a fake model returning recorded JSON; checks the request holds only cleaned segments and candidates, and that `unsure` leads to the question.
- **Filing and replies** (integration): a fake `gh` records argument arrays; no write happens without a confirmed read-back.
- **Main screen** (end to end, Playwright): fake microphone audio → hologram stages → read-back → "yes" → filed links; play update → revise → sent. Errors: whisper missing, model failure.
- **How it works** (end to end): opens from a stage, shows the last ramble's values, returns with the panel open.

## Out of scope

Later, not refused: phone access over Tailscale and undo; a scheduled update and notifications; the Lab screen; starting Herdr agents and a Herdr shortcut to Ramble; editing issue titles or bodies, closing or moving issues, a bug format; training on the history, a local model, a neural voice; other people using one install.
Never (PRODUCT.md non-goals): writing code, cloud hosting, writing to GitHub without a spoken yes, an always-on microphone, merging or deleting by voice.
