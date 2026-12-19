// Ramble's voice out (one sentence at a time from /api/speech) and the owner's
// voice in (tap to start, tap to stop, with a guard for a forgotten tap).
import { ApiError } from "./api";

/** Only ends a forgotten tap; a long ramble with pauses is fine. */
export const SILENCE_GUARD_MS = 30_000;
const SILENT_RMS = 0.01;
const CHECK_MS = 250;

export type Speaker = {
  /** Resolves true once spoken, false if stopped first. Throws when speech fails. */
  say(sentence: string): Promise<boolean>;
  stop(): void;
};

export function createSpeaker(): Speaker {
  let abort: AbortController | null = null;
  let audio: HTMLAudioElement | null = null;
  let settle: ((done: boolean) => void) | null = null;

  const finish = (done: boolean) => {
    const s = settle;
    settle = null;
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
      return new Promise<boolean>((resolve) => {
        settle = resolve;
        const el = new Audio(URL.createObjectURL(blob));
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
  /** Stops and returns what was recorded. */
  stop(): Promise<Blob>;
  cancel(): void;
};

/** Thrown when the browser won't give Ramble the microphone. */
export class NoMicrophone extends Error {}

export async function startRecording(
  onSilence: () => void,
): Promise<Recording> {
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    throw new NoMicrophone();
  }
  const recorder = new MediaRecorder(stream);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  recorder.start();

  const context = new AudioContext();
  const analyser = context.createAnalyser();
  context.createMediaStreamSource(stream).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  let lastSound = performance.now();
  const timer = window.setInterval(() => {
    analyser.getFloatTimeDomainData(samples);
    let sum = 0;
    for (const s of samples) sum += s * s;
    const now = performance.now();
    if (Math.sqrt(sum / samples.length) > SILENT_RMS) lastSound = now;
    else if (now - lastSound > SILENCE_GUARD_MS) onSilence();
  }, CHECK_MS);

  const release = () => {
    window.clearInterval(timer);
    void context.close();
    stream.getTracks().forEach((t) => t.stop());
  };

  return {
    stop: () =>
      new Promise<Blob>((resolve) => {
        recorder.onstop = () => {
          release();
          resolve(new Blob(chunks, { type: recorder.mimeType }));
        };
        recorder.stop();
      }),
    cancel: () => {
      recorder.onstop = release;
      recorder.stop();
    },
  };
}
