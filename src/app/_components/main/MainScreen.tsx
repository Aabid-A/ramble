"use client";
// The main screen: hear the update, answer it, ramble, and review the drafts.
// Every GitHub write waits for a spoken yes after a read-back; no button writes.
import { useEffect, useRef, useState } from "react";

import {
  judgeAnswer,
  NOTHING_FILED,
  NOTHING_SENT,
} from "@/lib/commands/answer";
import type { ReplyRequest } from "@/lib/replies";
import { withoutMarkers } from "@/lib/transcription/markers";
import {
  finalWords,
  type LiveTextStop,
  type LiveWords,
} from "@/lib/transcription/partial";

import {
  api,
  ApiError,
  type Item,
  type LiveOff,
  type Ramble,
  type Repo,
  type Update,
} from "./api";
import {
  createSpeaker,
  NoMicrophone,
  releaseMicrophone,
  startRecording,
  type Recording,
  type Speaker,
} from "./audio";
import { Drift } from "./Drift";
import { LiveText } from "./LiveText";
import {
  DraftsPanel,
  RepoStrip,
  StatsLine,
  UpdateList,
  type Stats,
} from "./parts";
import { PANEL_KEY } from "../stage-panel/panel-state";
import { StagePanel } from "../stage-panel/StagePanel";
import {
  emptyStages,
  stagesWith,
  type StagesState,
} from "../stage-panel/stages";
import { useHologram } from "../voice-visual/useHologram";
import { VoiceVisual } from "../voice-visual/VoiceVisual";
import type { RambleEvent } from "./api";
import { answerTo, expectedWords, stillOpen, type Purpose } from "./expected";

type Phase = "idle" | "listening" | "working" | "speaking";

/** Read outside the component body: the lint rules treat the clock as impure there. */
const now = () => performance.now();

/** Away from the window this long, the header count is gathered again. */
const AWAY_MS = 5 * 60 * 1000;

const NO_MIC =
  "Ramble can't hear you. Allow the microphone for localhost in your browser settings.";
const NO_REPOS =
  "No repos pushed to in the last 30 days. Say 'watch' and a repo name.";
const NOT_CAUGHT = "I didn't catch anything.";
const BARELY_HEARD = "I barely heard you. Check your microphone.";
const CANT_HEAR = "Can't hear you yet. Check your microphone.";
const NOT_TRANSCRIBED =
  "I couldn't transcribe that. Your audio is kept; say 'try again'.";
const NOT_GOT = "I didn't get that. Say next, repeat, or reply.";
/** Opens a ramble answer the server couldn't use (see src/lib/rambles). */
const NOT_UNDERSTOOD = "I didn't get that.";
const WAITING_ANSWER = "Say yes, no, drop or redo";

/** Shown when Ramble couldn't ask the server whether live text can run. */
const LIVE_UNCHECKED: LiveOff = {
  message:
    "Live text is off: Ramble couldn't check for its model. It checks again on the next tap.",
  command: null,
};

const NEXT_LABEL: Record<string, string> = {
  cleaning: "Splitting",
  splitting: "Matching repos",
  "repo-matching": "Matching issues",
  "issue-matching": "Drafting",
};

/**
 * The control that took a gone one's place: a redone draft's card is new, but
 * its "Redo draft 1" button is the same control to the owner.
 *
 * Only controls marked `data-same-control` qualify: ones that are safe to
 * press again. A Drop doesn't, since "Drop draft 1" after a drop is the next
 * draft's. The match is by aria-label, so a marked control's label must be
 * unique on the page and name its place (`Redo draft ${i + 1}`), not its content.
 */
function sameControl(gone: HTMLElement): HTMLElement | null {
  const label = gone.getAttribute("aria-label");
  return label && gone.hasAttribute("data-same-control")
    ? document.querySelector<HTMLElement>(
        `[data-same-control][aria-label="${CSS.escape(label)}"]`,
      )
    : null;
}

export function MainScreen() {
  const [phase, setPhaseState] = useState<Phase>("idle");
  const [label, setLabel] = useState("");
  const [display, setDisplay] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [repos, setRepos] = useState<Repo[] | null>(null);
  const [update, setUpdateState] = useState<Update | null>(null);
  const [heard, setHeardState] = useState(false);
  const [checking, setChecking] = useState(false);
  const gathering = useRef(false);
  /** The input has stayed near silent since listening started. */
  const [cantHear, setCantHear] = useState(false);
  /** The words heard so far while listening, then the transcription while working. */
  const [live, setLive] = useState<LiveWords | null>(null);
  /** Why live text is off; while it is, listening sends no live pass. */
  const [liveOff, setLiveOff] = useState<LiveOff | null>(null);
  /** The same, for a listen started from an older render's closure. */
  const liveOffNow = useRef<LiveOff | null>(null);
  const [playing, setPlaying] = useState<number | null>(null);
  const [updatePlaying, setUpdatePlaying] = useState(false);
  const [showUpdate, setShowUpdate] = useState(false);
  const [sent, setSent] = useState<Set<string>>(new Set());
  const [ramble, setRambleState] = useState<Ramble | null>(null);
  const [stages, setStages] = useState<StagesState>(emptyStages);
  const hologram = useHologram();
  const [panelOpen, setPanelState] = useState(false);
  const setPanelOpen = (next: boolean | ((open: boolean) => boolean)) =>
    setPanelState((open) => {
      const value = typeof next === "function" ? next(open) : next;
      sessionStorage.setItem(PANEL_KEY, value ? "open" : "closed");
      return value;
    });
  const [stats, setStats] = useState<Stats>({
    catchUpMs: null,
    toDraftsMs: null,
    tokens: null,
  });
  const [purposeKind, setPurposeKind] = useState<Purpose["kind"]>("ramble");

  const phaseRef = useRef<Phase>("idle");
  const updateRef = useRef<Update | null>(null);
  const rambleRef = useRef<Ramble | null>(null);
  /** The update was played to its end (or cut short with "enough"): U gathers a fresh one. */
  const heardRef = useRef(false);
  /** The newest gather; an older one that lands late is dropped. */
  const gatherId = useRef(0);
  /** U was pressed while a gather was in flight: play the update the moment it arrives. */
  const playOnArrival = useRef(false);
  const speakerRef = useRef<Speaker | null>(null);
  /** The recording, from the tap that starts it; a second tap may come before the microphone is ready. */
  const recording = useRef<Promise<Recording> | null>(null);
  const purpose = useRef<Purpose>({ kind: "ramble" });
  /** Set while a question is spoken or waits: the next tap answers it. */
  const answer = useRef<Purpose | null>(null);
  /** The update sentence playing, or to resume from. */
  const pos = useRef(0);
  const inUpdate = useRef(false);
  /** Set by Esc: whatever is still in flight must not speak or listen. A new action clears it. */
  const halted = useRef(false);
  const returnFocus = useRef<HTMLElement | null>(null);
  const startButton = useRef<HTMLButtonElement>(null);
  const keys = useRef<{
    talk: () => void;
    play: () => void;
    stop: () => void;
    gather: () => Promise<void>;
  } | null>(null);

  const setPhase = (next: Phase) => {
    phaseRef.current = next;
    setPhaseState(next);
  };
  const setHeard = (on: boolean) => {
    heardRef.current = on;
    setHeardState(on);
  };
  const setUpdate = (next: Update) => {
    updateRef.current = next;
    setUpdateState(next);
  };
  const setRamble = (next: Ramble | null) => {
    rambleRef.current = next;
    setRambleState(next);
  };
  const setInUpdate = (on: boolean) => {
    inUpdate.current = on;
    setUpdatePlaying(on);
  };
  const speaker = () => (speakerRef.current ??= createSpeaker());

  const idle = () => {
    setLabel("");
    setPhase("idle");
  };

  const fail = (e: unknown) => {
    setError(e instanceof Error ? e.message : "Something went wrong.");
    idle();
  };

  /** Speaks one sentence; true once spoken, false if stopped or it failed. */
  const say = async (text: string): Promise<boolean> => {
    if (halted.current) {
      answer.current = null; // a read-back nobody heard can't be answered
      idle();
      return false;
    }
    setDisplay(text);
    setLabel("");
    setPhase("speaking");
    try {
      return await speaker().say(text);
    } catch (e) {
      answer.current = null; // a read-back nobody heard can't be answered
      fail(e);
      return false;
    }
  };

  const sayThenIdle = async (text: string) => {
    if (await say(text)) idle();
  };

  /** Speaks a read-back or question, then listens for the answer. */
  const ask = async (text: string, next: Purpose) => {
    // a drafts answer remembers its question, so only the repos it offered bias the hearing
    const asked =
      next.kind === "ramble-answer" ? { ...next, question: text } : next;
    answer.current = asked;
    if (await say(text)) await listen(asked);
  };

  const listen = async (next: Purpose) => {
    if (halted.current) return idle();
    answer.current = null;
    purpose.current = next;
    setPurposeKind(next.kind);
    setError(null);
    setLabel(next.kind === "ramble-answer" ? WAITING_ANSWER : "Listening");
    setLive(null);
    setPhase("listening");
    // The owner may have installed the model since, so while live text is off each
    // tap asks again. Recording doesn't wait for the answer: live text joins when it comes.
    const liveListener = (
      liveOffNow.current ? checkLiveText() : Promise.resolve()
    ).then(() =>
      liveOffNow.current
        ? undefined // the stage panel already says why: listening works as before
        : {
            onWords: (words: LiveWords) => {
              setLive(words);
              if (words.words.length > 0) setCantHear(false); // words came, so it hears
            },
            onMiss: (error: unknown) =>
              console.warn("A live text pass failed; the next one runs", error),
            onStop: liveTextStopped,
          },
    );
    const started = startRecording(
      () => void finishListening(),
      setCantHear,
      liveListener,
    );
    recording.current = started;
    try {
      await started;
    } catch (e) {
      if (recording.current === started) recording.current = null;
      if (e instanceof NoMicrophone) {
        setError(NO_MIC);
        idle();
      } else fail(e);
    }
  };

  /** Asks whether live text can run; the stage panel shows why not. */
  const checkLiveText = () => {
    const show = (off: LiveOff | null) => {
      liveOffNow.current = off;
      setLiveOff(off);
    };
    return api.liveOff().then(show, (error: unknown) => {
      console.warn("Ramble couldn't check whether live text can run", error);
      show(LIVE_UNCHECKED);
    });
  };

  /** Listening goes on without live text; the stage panel says why. */
  const liveTextStopped = (why: LiveTextStop) => {
    if (why.reason === "slow") return; // only this recording; the final pass still runs
    console.warn(
      "Live text stopped: its model is missing or unreadable",
      why.error,
    );
    void checkLiveText();
  };

  const finishListening = async () => {
    const pending = recording.current;
    if (!pending) return;
    recording.current = null;
    const p = purpose.current;
    // An answer Ramble can't use leaves its question open: the next tap answers it.
    if (p.kind === "ramble-answer") answer.current = p;
    setPhase("working");
    let audio: Blob;
    try {
      const done = await (await pending).stop();
      if (!done.heard) return await sayThenIdle(BARELY_HEARD);
      audio = done.blob;
    } catch {
      return; // no microphone: listen() already said so
    }
    try {
      if (p.kind === "ramble") return await runRamble(audio);
      setLabel("Transcribing");
      const text = await hear(
        audio,
        expectedWords(
          p,
          (repos ?? []).map((r) => r.name),
        ),
      );
      if (text === null) return;
      if (p.kind === "update") return await onUpdateCommand(text);
      if (p.kind === "reply") return await onReplyAnswer(text, p);
      return await onRambleAnswer(p.prefix ? `${p.prefix} ${text}` : text, p);
    } catch (e) {
      fail(e);
    }
  };

  /** Transcribes a short answer; null when there was nothing to act on. */
  const hear = async (
    audio: Blob,
    expect: string[],
  ): Promise<string | null> => {
    try {
      const t = await api.transcribe(audio, expect);
      void api.discardAudio(t.audioId);
      const text = withoutMarkers(t.text);
      setLive(finalWords(text));
      if (text === "") {
        await sayThenIdle(NOT_CAUGHT);
        return null;
      }
      return text;
    } catch (e) {
      if (e instanceof ApiError && e.code === "not-installed") fail(e);
      else await sayThenIdle(NOT_TRANSCRIBED);
      return null;
    }
  };

  // The update

  const currentItem = (): number | null => {
    const u = updateRef.current;
    if (!u) return null;
    const i = u.items.findIndex(
      (it) => it.sentence === u.sentences[pos.current],
    );
    return i === -1 ? null : i;
  };

  /** Gathers the update from GitHub again; U plays it on arrival if pressed meanwhile. */
  const gather = async (): Promise<void> => {
    const id = ++gatherId.current;
    const opened = now();
    gathering.current = true;
    setChecking(true);
    try {
      const u = await api.update();
      if (id !== gatherId.current) return;
      setUpdate(u);
      setHeard(false);
      if (!inUpdate.current) pos.current = 0;
      if (u.items.length > 0)
        setStats((s) => ({ ...s, catchUpMs: now() - opened }));
      gathering.current = false;
      setChecking(false);
      if (playOnArrival.current) {
        playOnArrival.current = false;
        if (phaseRef.current === "idle") {
          remember();
          void playUpdate(0);
        }
      }
    } catch (e) {
      if (id !== gatherId.current) return;
      playOnArrival.current = false;
      gathering.current = false;
      setChecking(false);
      setError(e instanceof Error ? e.message : "Something went wrong.");
    }
  };

  const playUpdate = async (from: number) => {
    const u = updateRef.current;
    if (!u) return;
    setShowUpdate(true);
    setInUpdate(true);
    for (let i = from; i < u.sentences.length; i++) {
      pos.current = i;
      setPlaying(i);
      if (!(await say(u.sentences[i]!))) return; // stopped: the place is kept
    }
    setInUpdate(false);
    setPlaying(null);
    pos.current = 0;
    setHeard(true);
    void api.heard(u.until);
    idle();
  };

  const onUpdateCommand = async (text: string) => {
    const u = updateRef.current!;
    const {
      command: c,
      index,
      say: why,
    } = await api.command(text, u.items, currentItem());
    const item = index === undefined ? undefined : u.items[index];
    switch (c.kind) {
      case "next":
        return playUpdate(pos.current + 1);
      case "repeat":
        return playUpdate(pos.current);
      case "stop":
        setInUpdate(false);
        return idle();
      case "enough":
        setInUpdate(false);
        setPlaying(null);
        setHeard(true);
        void api.heard(u.until);
        return idle();
      case "reply":
      case "revise":
      case "unblock":
      case "option":
      case "approve": {
        if (!item) return sayThenIdle(why ?? NOT_GOT);
        const request: ReplyRequest =
          c.kind === "option"
            ? { kind: "option", option: c.option }
            : c.kind === "approve"
              ? { kind: "approve" }
              : { kind: c.kind, words: c.words };
        return prepare(request, item);
      }
      case "tell-more": {
        if (!item) return sayThenIdle(why ?? NOT_GOT);
        const more = await api.tellMore(item);
        if (await say(more.say)) await playUpdate(pos.current + 1);
        return;
      }
      default:
        setInUpdate(false);
        return sayThenIdle(c.kind === "unrecognised" ? c.say : NOT_GOT);
    }
  };

  const prepare = async (request: ReplyRequest, item: Item) => {
    const prepared = await api.prepareReply(request, item);
    if (!prepared.ok) return sayThenIdle(prepared.say);
    await ask(prepared.say, {
      kind: "reply",
      action: prepared.action,
      item,
      request,
    });
  };

  const onReplyAnswer = async (
    text: string,
    p: Extract<Purpose, { kind: "reply" }>,
  ) => {
    const verdict = judgeAnswer(text);
    if (verdict === "yes") {
      const result = await api.confirmReply(p.action);
      if (result.say === "Sent.") {
        setSent((s) => new Set(s).add(p.item.sentence));
      }
      if (await say(result.say)) await playUpdate(pos.current + 1);
      return;
    }
    if (verdict === "no") {
      if (await say("Okay. Nothing sent.")) await playUpdate(pos.current + 1);
      return;
    }
    const c = (await api.command(text, [], null)).command;
    // only a reply or a revision has words to redo
    const { request } = p;
    const canRedo = request.kind !== "option" && request.kind !== "approve";
    if (c.kind === "redo" && canRedo) {
      return prepare({ kind: request.kind, words: c.words }, p.item);
    }
    if (verdict === "mixed" || c.kind === "redo") {
      return ask(
        canRedo ? NOTHING_SENT : "Nothing sent yet. Say yes to send, or no.",
        p,
      );
    }
    await ask(
      canRedo
        ? "I didn't get that. Say yes, no, or redo."
        : "I didn't get that. Say yes or no.",
      p,
    );
  };

  // A ramble

  const runRamble = (audio: Blob) => {
    const abort = new AbortController();
    return showStages(api.ramble(audio, abort.signal), abort);
  };

  /** A word edited in the stage panel: saved, then the stages run again from cleaning. */
  const editWord = (heard: string, meant: string) => {
    const { audioId, transcription } = stages;
    if (!audioId || transcription === null || phaseRef.current !== "idle")
      return;
    remember();
    speaker().stop();
    answer.current = null;
    setError(null);
    setPhase("working");
    const abort = new AbortController();
    void showStages(
      api.rerun({ audioId, transcription, heard, meant }, abort.signal),
      abort,
    ).catch(fail);
  };

  /**
   * Follows one ramble's stages as they stream in: the stage panel and the
   * hologram take every event, and nothing here waits on the hologram, so the
   * drafts and read-back come the moment drafting returns.
   */
  const showStages = async (
    events: AsyncGenerator<RambleEvent>,
    abort: AbortController,
  ) => {
    const started = performance.now();
    setStages(emptyStages);
    hologram.reset();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches)
      setPanelOpen(true); // no hologram: the stage panel shows the stages
    setLabel("Transcribing");
    for await (const event of events) {
      const heard =
        event.type === "transcription" ? withoutMarkers(event.text) : null;
      if (heard !== "") {
        setStages((s) => stagesWith(s, event));
        hologram.push(event);
      }
      if (event.type === "error") {
        setError(event.message);
        return idle();
      }
      if (event.type === "transcription") {
        setLive(finalWords(heard ?? ""));
        if (heard === "") {
          abort.abort();
          void api.discardAudio(event.audioId);
          return sayThenIdle(NOT_CAUGHT);
        }
        setLabel("Cleaning");
      } else if (event.type === "stage") {
        setLabel(NEXT_LABEL[event.stage] ?? "Drafting");
      } else if (event.type === "drafting") {
        const tokens = event.tokens.input + event.tokens.output;
        setStats((s) => ({ ...s, tokens }));
      } else if (event.type === "command") {
        // A drafts command said as a ramble: it ran; nothing was drafted.
        setRamble(event.ramble);
        if (event.say.trim().endsWith("?")) {
          return ask(event.say, { kind: "ramble-answer" });
        }
        return sayThenIdle(event.say);
      } else if (event.type === "say") {
        setStats((s) => ({ ...s, toDraftsMs: performance.now() - started }));
        if (event.ramble.phase === "failed") {
          setRamble(event.ramble.drafts.length > 0 ? event.ramble : null);
          // the next tap answers the failure: "try again"
          answer.current = answerTo(event.ramble);
          setError(event.say);
          return idle();
        }
        setRamble(event.ramble);
        setLabel("Ready to file");
        return ask(event.say, { kind: "ramble-answer" });
      }
    }
    idle(); // the stream ended without a read-back
  };

  const onRambleAnswer = async (
    text: string,
    asked: Extract<Purpose, { kind: "ramble-answer" }>,
  ) => {
    answer.current = null;
    const result = await api.answerRamble(text);
    setRamble(result.ramble);
    // Drafting still failed: an answer that wasn't "try again" gets the
    // failure back as is, and the next tap answers it again.
    const failed = result.ramble?.phase === "failed";
    if (
      failed ||
      result.say === NOTHING_FILED ||
      result.say.startsWith(NOT_UNDERSTOOD)
    ) {
      // Said once, then idle; the open question stays for the next tap.
      answer.current = failed ? answerTo(result.ramble) : stillOpen(asked);
      return sayThenIdle(result.say);
    }
    if (result.say.trim().endsWith("?")) {
      await ask(result.say, { kind: "ramble-answer" });
    } else await sayThenIdle(result.say);
  };

  // Controls

  const remember = () => {
    halted.current = false;
    const active = document.activeElement;
    returnFocus.current =
      active instanceof HTMLElement && active !== document.body
        ? active
        : startButton.current;
  };

  const talk = () => {
    const now = phaseRef.current;
    if (now === "working") return;
    if (now === "listening") return void finishListening();
    remember();
    const next =
      answer.current ??
      (inUpdate.current
        ? { kind: "update" as const }
        : { kind: "ramble" as const });
    speaker().stop();
    void listen(next);
  };

  const play = () => {
    const now = phaseRef.current;
    if (now === "working" || now === "listening") return;
    if (inUpdate.current && now === "speaking") return stop();
    remember();
    answer.current = null;
    speaker().stop();
    if (gathering.current || !updateRef.current || heardRef.current) {
      // A fresh one is coming, or none is loaded, or the last one is finished.
      playOnArrival.current = true;
      if (!gathering.current) void gather();
      return;
    }
    void playUpdate(pos.current);
  };

  /** Esc: stops speech or listening, keeps the update's place, sends nothing. */
  const stop = () => {
    speaker().stop();
    recording.current?.then((r) => r.cancel()).catch(() => {});
    recording.current = null;
    releaseMicrophone();
    answer.current = null;
    setInUpdate(false);
    halted.current = true;
    // Work still loading keeps the screen busy, so no new tap can start beside
    // it; it reaches the halted say() and goes idle by itself.
    if (phaseRef.current === "working") setLabel("Stopping");
    else idle();
  };

  /** A draft button stops speech or listening first, sending nothing, then does its own work. */
  const interrupt = () => {
    speaker().stop();
    recording.current?.then((r) => r.cancel()).catch(() => {});
    recording.current = null;
    answer.current = null;
    setInUpdate(false); // as Esc: the next Space starts a ramble, not an update answer
  };

  const fileDrafts = () => {
    const r = rambleRef.current;
    if (!r || phaseRef.current === "working") return;
    remember();
    interrupt();
    void ask(r.say, { kind: "ramble-answer" });
  };

  const dropDraft = (n: number) => {
    if (phaseRef.current === "working") return;
    remember();
    interrupt();
    setLabel("");
    setPhase("working");
    void onRambleAnswer(`drop ${n}`, answerTo(rambleRef.current)).catch(fail);
  };

  const redoDraft = (n: number) => {
    if (phaseRef.current === "working") return;
    remember();
    interrupt();
    void listen(answerTo(rambleRef.current, `redo ${n}:`));
  };

  useEffect(() => {
    keys.current = { talk, play, stop, gather };
  });

  // Gather the update on open; drafts kept from last time come back.
  useEffect(() => {
    api.repos().then(setRepos, fail);
    void keys.current?.gather(); // catch up: open to the update gathered
    api.pendingRamble().then(
      (r) => r && setRamble(r),
      () => {},
    );
    // the stage panel says why live text is off before the first tap, too
    void checkLiveText();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on open
  }, []);

  // back from How it works: the panel is as it was left
  useEffect(() => {
    // sessionStorage exists only in the browser, so this cannot be the initial state
    // (the server render would not match it)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (sessionStorage.getItem(PANEL_KEY) === "open") setPanelState(true);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const t = e.target as HTMLElement | null;
      const typing = t?.closest("input, textarea, [contenteditable]");
      if (typing) return;
      if (e.key === "Escape") return keys.current?.stop();
      if (e.key === " ") {
        // Space always talks, even on a focused button (Enter still presses it)
        e.preventDefault();
        return keys.current?.talk();
      }
      if (e.key === "u" || e.key === "U") keys.current?.play();
    };
    // a button would otherwise click itself on Space's keyup
    const onKeyUp = (e: KeyboardEvent) => {
      if (
        e.key === " " &&
        !(e.target as HTMLElement | null)?.closest(
          "input, textarea, [contenteditable]",
        )
      )
        e.preventDefault();
    };
    let hiddenAt = 0;
    const onHidden = () => {
      if (document.hidden) {
        hiddenAt = Date.now();
        releaseMicrophone();
      } else if (hiddenAt && Date.now() - hiddenAt >= AWAY_MS) {
        void keys.current?.gather(); // away long enough for the count to be stale
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKeyUp);
    document.addEventListener("visibilitychange", onHidden);
    return () => {
      releaseMicrophone();
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  // Focus comes back to where the owner acted once an exchange ends.
  useEffect(() => {
    if (phase !== "idle") return;
    const active = document.activeElement;
    if (active && active !== document.body) return;
    const back = returnFocus.current;
    if (!back) return; // nothing to return to before the first exchange
    (back.isConnected
      ? back
      : (sameControl(back) ?? startButton.current)
    )?.focus();
  }, [phase]);

  const listening = phase === "listening";
  const countLine =
    checking && update
      ? "Checking…"
      : update
        ? heard
          ? "Heard"
          : update.items.length === 0 && repos?.length === 0
            ? NO_REPOS
            : update.countLine
        : repos?.length === 0
          ? NO_REPOS
          : repos
            ? `Checking ${repos.length} repos…`
            : "Checking repos…";
  const playingItem =
    update && playing !== null
      ? (update.items.find((i) => i.sentence === update.sentences[playing]) ??
        null)
      : null;
  const side = ramble ? "drafts" : showUpdate && update ? "update" : null;
  const stageNow = phase === "working" || listening ? label : null;

  return (
    <div className="ms" data-phase={phase} data-side={side ?? "none"}>
      <header className="ms-header">
        <h1 className="label ms-brand">Ramble</h1>
        <p className="label ms-count" aria-live="polite">
          <span key={countLine} className="ms-arrive">
            {countLine}
          </span>
        </p>
        <p className="label ms-keys" aria-hidden="true">
          Space talk · U update · Esc stop
        </p>
      </header>

      <div className="ms-body">
        <StagePanel
          open={panelOpen}
          onToggle={() => setPanelOpen((o) => !o)}
          stages={stages}
          current={stageNow}
          busy={phase !== "idle"}
          onEditWord={editWord}
          liveOff={liveOff}
        />

        <main className="ms-main">
          <VoiceVisual
            state={phase === "working" ? "thinking" : phase}
            onToggle={() => keys.current?.talk()}
            hologram={hologram.holo}
          />

          <div className="ms-controls">
            <p className="ms-display" role="status">
              {label && (
                <span key={label} className="label ms-state ms-arrive">
                  {label}
                </span>
              )}
              {listening && (
                <span className="ms-hint">{cantHear ? CANT_HEAR : ""}</span>
              )}
              {display && !listening && phase !== "working" && (
                <span key={display} className="ms-said ms-arrive">
                  {display}
                </span>
              )}
            </p>
            {/* live text off: nothing here, so the screen is as it was before live text */}
            {!liveOff && (listening || phase === "working") && (
              <LiveText words={live} />
            )}
            {error && (
              <p className="ms-error" role="alert">
                {error}
              </p>
            )}
            <div className="ms-actions">
              <button
                ref={startButton}
                type="button"
                className="ms-button ms-primary"
                data-listening={listening}
                disabled={phase === "working"}
                onClick={() => keys.current?.talk()}
              >
                {listening
                  ? purposeKind === "ramble"
                    ? "Stop and draft"
                    : "Stop listening"
                  : "Start a ramble"}
                <kbd>Space</kbd>
              </button>
              <button
                type="button"
                className="ms-button"
                disabled={!update || phase === "working" || listening}
                onClick={() => keys.current?.play()}
              >
                {updatePlaying && phase === "speaking" ? "Stop" : "Play update"}
                <kbd>U</kbd>
              </button>
            </div>
          </div>
        </main>

        {side === "drafts" && ramble && (
          <DraftsPanel
            ramble={ramble}
            busy={phase === "working"}
            onFile={fileDrafts}
            onDrop={dropDraft}
            onRedo={redoDraft}
          />
        )}
        {side === "update" && update && (
          <UpdateList update={update} playing={playingItem} sent={sent} />
        )}
      </div>

      <footer className="ms-footer">
        <RepoStrip
          repos={repos}
          onToggle={(action, repo) =>
            api.setRepo(action, repo.fullName).then((next) => {
              setRepos(next);
              void gather(); // focus, watch and mute change what the update covers
            }, fail)
          }
        />
        <StatsLine stats={stats} />
      </footer>
      <Drift />
    </div>
  );
}
