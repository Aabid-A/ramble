// startRecording's "Can't hear you yet" wiring, with a scripted microphone: the 100 ms
// timer, which input counts as a voice, and the hint clearing when the recording ends.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { startRecording } from "./audio";

/** The microphone's RMS at a time in ms since the recording started. */
let mic: (ms: number) => number = () => 0;
let started = 0;

class FakeAnalyser {
  fftSize = 256;
  connect() {}
  getFloatTimeDomainData(out: Float32Array) {
    out.fill(mic(performance.now() - started));
  }
}

class FakeContext {
  createAnalyser = () => new FakeAnalyser();
  createMediaStreamSource = () => ({ connect() {} });
  close = () => Promise.resolve();
}

class FakeRecorder {
  mimeType = "audio/webm";
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  start() {}
  stop() {
    this.onstop?.();
  }
}

const stream = {
  getAudioTracks: () => [{ readyState: "live" }],
  getTracks: () => [],
};

/** Quiet AirPods: room hiss, with syllables (180 ms on, 120 off) from `from` ms. */
const speechFrom = (from: number) => (ms: number) =>
  ms >= from && (ms - from) % 300 < 180 ? 0.015 : 0.0004;

async function record() {
  const hints: boolean[] = [];
  started = performance.now();
  const recording = await startRecording(
    () => {},
    (show) => hints.push(show),
  );
  return { hints, recording };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("navigator", {
    mediaDevices: { getUserMedia: () => Promise.resolve(stream) },
  });
  vi.stubGlobal("AudioContext", FakeContext);
  vi.stubGlobal("MediaRecorder", FakeRecorder);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("startRecording's silence hint", () => {
  it("shows after 2 s of a dead input, not before", async () => {
    mic = () => 0;
    const { hints, recording } = await record();
    vi.advanceTimersByTime(1900);
    expect(hints).toEqual([]);
    vi.advanceTimersByTime(200);
    expect(hints).toEqual([true]);
    recording.cancel();
  });

  it("clears as soon as a voice arrives after it shows", async () => {
    mic = speechFrom(3000);
    const { hints, recording } = await record();
    vi.advanceTimersByTime(2900);
    expect(hints).toEqual([true]);
    vi.advanceTimersByTime(700);
    expect(hints).toEqual([true, false]);
    recording.cancel();
  });

  it("never shows when the voice starts on the first tick", async () => {
    mic = speechFrom(0);
    const { hints, recording } = await record();
    vi.advanceTimersByTime(5000);
    expect(hints).toEqual([]);
    recording.cancel();
  });

  it("doesn't count plain loudness as a voice: a steady fan still shows it", async () => {
    // well above the silence guard's 0.01, but flat, so the adaptive level stays low
    mic = (ms) => 0.03 * (0.9 + 0.2 * (Math.floor(ms / 100) % 2));
    const { hints, recording } = await record();
    vi.advanceTimersByTime(2100);
    expect(hints).toEqual([true]);
    recording.cancel();
  });

  it("clears when the recording is stopped or cancelled while it shows", async () => {
    mic = () => 0;
    const stopped = await record();
    vi.advanceTimersByTime(2100);
    await stopped.recording.stop();
    expect(stopped.hints).toEqual([true, false]);

    const cancelled = await record();
    vi.advanceTimersByTime(2100);
    cancelled.recording.cancel();
    expect(cancelled.hints).toEqual([true, false]);
    // and the timer is gone: nothing more arrives
    vi.advanceTimersByTime(5000);
    expect(cancelled.hints).toEqual([true, false]);
  });
});
