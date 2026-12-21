// Ramble's voice out (one sentence at a time from /api/speech) and the owner's
// voice in (tap to start, tap to stop, with a guard for a forgotten tap).
import {
  startLiveText,
  type LiveTextSettings,
} from "@/lib/transcription/partial";

import {
  analyserLevel,
  clearLevelSource,
  rmsOf,
  setLevelSource,
  showHint,
  speechLevel,
  startHint,
  stepHint,
} from "../voice-visual/level";

import { api, ApiError } from "./api";
import {
  chooseInput,
  cleanLabel,
  constraintsFor,
  micName,
  realInputs,
  type Input,
} from "./mic";

/** Only ends a forgotten tap; a long ramble with pauses is fine. */
export const SILENCE_GUARD_MS = 30_000;
const SILENT_RMS = 0.01;

export type Speaker = {
  /** Resolves true once spoken, false if stopped first. Throws when speech fails. */
  say(sentence: string): Promise<boolean>;
  stop(): void;
};

/** Waits this long for the audio graph to run; past it the speech plays unmetered. */
const RESUME_MS = 150;

export function createSpeaker(): Speaker {
  let abort: AbortController | null = null;
  let audio: HTMLAudioElement | null = null;
  let settle: ((done: boolean) => void) | null = null;
  let context: AudioContext | null = null;
  let meter: (() => void) | null = null;
  /** One level for the whole speech, so each sentence starts from what the last learned. */
  const voice = speechLevel();

  /** Routes the speech through an analyser so the voice visual moves with it. Only once the
   *  graph runs: a suspended graph would silence the speech instead. */
  const metered = async (el: HTMLAudioElement) => {
    try {
      context ??= new AudioContext();
      const ctx = context;
      await Promise.race([
        ctx.resume(),
        new Promise((r) => setTimeout(r, RESUME_MS)),
      ]);
      if (ctx.state !== "running") return;
      const source = ctx.createMediaElementSource(el);
      const analyser = ctx.createAnalyser();
      source.connect(analyser);
      analyser.connect(ctx.destination);
      const level = analyserLevel(analyser, voice);
      setLevelSource(level);
      meter = () => {
        clearLevelSource(level);
        source.disconnect();
        analyser.disconnect();
      };
    } catch {
      meter = null; // no Web Audio: the speech still plays and the ring keeps its resting waves
    }
  };

  const finish = (done: boolean) => {
    const s = settle;
    settle = null;
    meter?.();
    meter = null;
    audio?.pause();
    if (audio?.src) URL.revokeObjectURL(audio.src);
    audio = null;
    abort = null;
    s?.(done);
  };

  return {
    async say(sentence) {
      abort?.abort(); // a sentence still fetching never plays over this one
      finish(false);
      const controller = new AbortController();
      abort = controller;
      let response: Response;
      try {
        response = await fetch("/api/speech", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sentence }),
          signal: controller.signal,
        });
      } catch {
        return false; // stopped while fetching
      }
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as {
          message?: string;
        };
        throw new ApiError(body.message ?? "Ramble couldn't speak.");
      }
      const blob = await response.blob();
      if (controller.signal.aborted) return false;
      const el = new Audio(URL.createObjectURL(blob));
      await metered(el);
      if (controller.signal.aborted) {
        meter?.();
        meter = null;
        URL.revokeObjectURL(el.src);
        return false;
      }
      return new Promise<boolean>((resolve) => {
        settle = resolve;
        audio = el;
        el.onended = () => finish(true);
        el.onerror = () => finish(true);
        el.play().catch(() => finish(true));
      });
    },
    stop() {
      abort?.abort();
      finish(false);
    },
  };
}

export type Recording = {
  /** Stops and returns what was recorded, and whether anything but near silence came in. */
  stop(): Promise<{ blob: Blob; heard: boolean }>;
  cancel(): void;
};

/** Thrown when the browser won't give Ramble the microphone. */
export class NoMicrophone extends Error {}

/** Below this the whole recording counts as no sound at all. */
const BARELY_RMS = 0.003;
/** The recorder hands over audio this often, so a live text pass sends what was just said. */
const CHUNK_MS = 250;

// The microphone stream stays open between taps, so the first word after a tap
// isn't lost to the microphone waking up. It is let go by releaseMicrophone().
let open: Promise<MediaStream> | null = null;

function microphone(): Promise<MediaStream> {
  const live = open;
  if (live) {
    return live.then((s) =>
      s.getAudioTracks().some((t) => t.readyState === "live")
        ? s
        : ((open = null), microphone()),
    );
  }
  const asked = openMicrophone().catch(() => {
    throw new NoMicrophone();
  });
  open = asked;
  asked.catch(() => {
    if (open === asked) open = null;
  });
  return asked;
}

export type MicInfo = {
  inUse: string;
  inputs: Input[];
  saved: string | null;
  /** Set when the chosen microphone couldn't be opened and another is in use. */
  problem: string | null;
};

let info: MicInfo | null = null;
const listeners = new Set<(info: MicInfo | null) => void>();
const setInfo = (next: MicInfo | null) => {
  info = next;
  listeners.forEach((l) => l(next));
};

/** Follows which microphone is in use; calls back at once with what is known. */
export function watchMicrophone(
  listener: (info: MicInfo | null) => void,
): () => void {
  listeners.add(listener);
  listener(info);
  return () => void listeners.delete(listener);
}

/** The microphone to open: raw audio, and the built-in mic over a Bluetooth headset. */
async function openMicrophone(): Promise<MediaStream> {
  const devices = navigator.mediaDevices;
  const saved = await api.micChoice().catch((e: unknown) => {
    console.warn(
      "Ramble couldn't read the saved microphone; using automatic",
      e,
    );
    return null;
  });
  const inputsOf = async (): Promise<Input[]> =>
    (await devices.enumerateDevices())
      .filter((d) => d.kind === "audioinput")
      .map((d) => ({ deviceId: d.deviceId, label: d.label }));
  let inputs: Input[] = [];
  try {
    inputs = await inputsOf();
  } catch (e) {
    console.warn("Ramble couldn't list the microphones", e);
  }
  // With permission already given the labels are known, so the right device opens at once:
  // opening the default AirPods first would flip them to hands-free mode and back.
  const known = inputs.some((i) => i.label !== "");
  const defaultEntry = inputs.find((i) => i.deviceId === "default");
  let stream: MediaStream | null = null;
  let defaultLabel: string | null =
    known && defaultEntry ? cleanLabel(defaultEntry.label) : null;
  if (defaultLabel === null) {
    // first run (no labels yet) or no "default" entry: open the default to learn it
    stream = await devices.getUserMedia(constraintsFor(null));
    defaultLabel = stream.getAudioTracks()[0]?.label ?? null;
    inputs = await inputsOf().catch((e: unknown) => {
      console.warn("Ramble couldn't list the microphones", e);
      return inputs;
    });
  }
  const pick = chooseInput(inputs, saved, defaultLabel);
  let problem: string | null = null;
  if (pick && (stream === null || pick.label !== defaultLabel)) {
    try {
      const chosen = await devices.getUserMedia(constraintsFor(pick));
      stream?.getTracks().forEach((t) => t.stop());
      stream = chosen;
    } catch (e) {
      console.warn("Ramble couldn't open the chosen microphone", e);
      problem = `Couldn't open ${micName(pick.label)}.`; // the name the panel shows
    }
  }
  stream ??= await devices.getUserMedia(constraintsFor(null));
  const label = stream.getAudioTracks()[0]?.label ?? defaultLabel ?? "";
  setInfo({
    inUse: cleanLabel(label),
    inputs: realInputs(inputs),
    saved,
    problem,
  });
  return stream;
}

/**
 * Saves the owner's choice (null: automatic) and opens that microphone now, so the
 * panel shows the result. Throws with the words to show when saving or opening fails.
 */
export async function chooseMicrophone(label: string | null): Promise<void> {
  await api.chooseMic(label);
  releaseMicrophone();
  const keep = info;
  try {
    await microphone();
  } catch (e) {
    console.warn("Ramble couldn't open the chosen microphone", e);
    // nothing is open now: say so, and keep the picker so another input can be chosen
    if (keep) setInfo({ ...keep, inUse: "", saved: label, problem: null });
    throw new NoMicrophone("Ramble couldn't open that microphone.");
  }
}

/** Lets the microphone go: on Esc, when the page is hidden, and on leaving. */
export function releaseMicrophone(): void {
  const was = open;
  open = null;
  void was?.then((s) => s.getTracks().forEach((t) => t.stop())).catch(() => {});
}

/** What the page does with live text: its words, a failed pass, and why it stopped. */
export type LiveListener = Omit<LiveTextSettings, "pass" | "stopsOn">;

/** The one failed live pass no later pass gets past: the small model is missing or unreadable. */
const liveModelOff = (error: unknown) =>
  error instanceof ApiError && error.code === "live-off";

/**
 * Starts listening to the owner's ramble. `onSilence` ends a forgotten tap; `onHint` says
 * whether "Can't hear you yet" should show: true once no voice has come in for 2 s from
 * the start, false as soon as a voice arrives and when listening ends. `live` gets the
 * words heard so far, about once a second, until listening ends; without it no live
 * pass is sent. It may come later than the tap (Ramble is still asking whether live
 * text can run): recording starts at once and live text joins when it arrives.
 */
export async function startRecording(
  onSilence: () => void,
  onHint: (show: boolean) => void,
  live?: LiveListener | PromiseLike<LiveListener | undefined>,
): Promise<Recording> {
  const stream = await microphone();
  const recorder = new MediaRecorder(stream);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  recorder.start(CHUNK_MS);
  let liveText: { stop: () => void } | undefined;
  let ended = false;
  const endLiveText = () => {
    ended = true;
    liveText?.stop();
  };
  void Promise.resolve(live).then((listener) => {
    if (!listener || ended) return; // listening ended before the answer came
    liveText = startLiveText({
      ...listener,
      stopsOn: liveModelOff,
      // the chunks so far make one playable file: the first holds the header
      pass: () =>
        chunks.length === 0
          ? Promise.resolve(null)
          : api.live(new Blob(chunks, { type: recorder.mimeType })),
    });
  });

  const context = new AudioContext();
  const analyser = context.createAnalyser();
  context.createMediaStreamSource(stream).connect(analyser);
  const level = analyserLevel(analyser);
  setLevelSource(level); // the voice visual stirs with the microphone
  const samples = new Float32Array(analyser.fftSize);
  let lastSound = performance.now();
  let loudest = 0;
  const sample = () => {
    analyser.getFloatTimeDomainData(samples);
    const rms = rmsOf(samples);
    loudest = Math.max(loudest, rms);
    return rms;
  };
  let hint = startHint();
  let hinting = false;
  let lastTick = performance.now();
  const timer = window.setInterval(() => {
    const now = performance.now();
    if (sample() > SILENT_RMS) lastSound = now;
    else if (now - lastSound > SILENCE_GUARD_MS) onSilence();
    // Only the pulse counts as a voice: a steady fan or one click is not one. `level` is
    // the meter the visual reads too, about 60 times a second; its 4 ms guard keeps one
    // frame from counting twice. In a background tab this timer slows to about once a
    // second and the meter caps each step at 0.25 s, so its floor learns more slowly
    // there. The hint only needs to know whether a voice came, so that is harmless.
    hint = stepHint(hint, level().pulse, now - lastTick);
    lastTick = now;
    if (showHint(hint) !== hinting) onHint((hinting = !hinting));
  }, 100);

  const release = () => {
    endLiveText();
    if (hinting) onHint((hinting = false));
    clearLevelSource(level);
    window.clearInterval(timer);
    void context.close(); // the stream stays open for the next tap
  };

  return {
    stop: () =>
      new Promise((resolve) => {
        endLiveText(); // a pass still running can't land over the final transcription
        sample();
        recorder.onstop = () => {
          release();
          resolve({
            blob: new Blob(chunks, { type: recorder.mimeType }),
            heard: loudest > BARELY_RMS,
          });
        };
        recorder.stop();
      }),
    cancel: () => {
      recorder.onstop = release;
      recorder.stop();
    },
  };
}
