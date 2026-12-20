// startRecording's "Can't hear you yet" wiring, with a scripted microphone: the 100 ms
// timer, which input counts as a voice, and the hint clearing when the recording ends.
// Then createSpeaker's level against the microphone's, with scripted speech.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { readLevel, type Level } from "../voice-visual/level";

import type { LiveTextStop, LiveWords } from "@/lib/transcription/partial";

import { ApiError } from "./api";
import { createSpeaker, startRecording } from "./audio";

/** The microphone's RMS at a time in ms since the recording started. */
let mic: (ms: number) => number = () => 0;
let started = 0;

class FakeAnalyser {
  fftSize = 256;
  connect() {}
  disconnect() {}
  getFloatTimeDomainData(out: Float32Array) {
    out.fill(mic(performance.now() - started));
  }
}

const node = () => ({ connect() {}, disconnect() {} });

class FakeContext {
  state = "running";
  destination = node();
  resume = () => Promise.resolve();
  createAnalyser = () => new FakeAnalyser();
  createMediaStreamSource = node;
  createMediaElementSource = node;
  close = () => Promise.resolve();
}

/** Ramble's speech: plays until the test ends it. */
class FakeAudio {
  src: string;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(src: string) {
    this.src = src;
  }
  play = () => Promise.resolve();
  pause() {}
}

class FakeRecorder {
  static last: FakeRecorder | null = null;
  constructor() {
    FakeRecorder.last = this;
  }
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
  vi.stubGlobal("Audio", FakeAudio);
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.resolve({ ok: true, blob: () => new Blob() })),
  );
  vi.stubGlobal("URL", {
    createObjectURL: () => "blob:",
    revokeObjectURL() {},
  });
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

describe("live text while recording", () => {
  it("sends the audio so far about once a second, and nothing after stop", async () => {
    const sent: Blob[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: { body?: unknown }) => {
        if (url === "/api/transcribe?live=1" && init?.body instanceof Blob)
          sent.push(init.body);
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ text: "hello there" }),
        });
      }),
    );
    const words: LiveWords[] = [];
    const recording = await startRecording(
      () => {},
      () => {},
      { onWords: (w) => words.push(w) },
    );
    await vi.advanceTimersByTimeAsync(1000);
    expect(sent).toEqual([]); // no audio yet, so nothing is sent

    FakeRecorder.last!.ondataavailable!({ data: new Blob(["a"]) });
    FakeRecorder.last!.ondataavailable!({ data: new Blob(["b"]) });
    await vi.advanceTimersByTimeAsync(1000);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.size).toBe(2); // every chunk so far, as one file
    expect(words).toEqual([
      { words: ["hello", "there"], sure: [false, false] },
    ]);

    await recording.stop();
    await vi.advanceTimersByTimeAsync(5000);
    expect(sent).toHaveLength(1);
  });
});

describe("live text's slow pass", () => {
  it("pauses live text for the recording, and the final recording still comes whole", async () => {
    const sent: number[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (url === "/api/transcribe?live=1") sent.push(performance.now());
        const answer = {
          ok: true,
          json: () => Promise.resolve({ text: "hi" }),
        };
        // every live pass takes 1.6 s, past the 1.5 s limit
        return new Promise((resolve) =>
          setTimeout(() => resolve(answer), 1600),
        );
      }),
    );
    const stops: unknown[] = [];
    const recording = await startRecording(
      () => {},
      () => {},
      { onWords: () => {}, onStop: (why) => stops.push(why) },
    );
    FakeRecorder.last!.ondataavailable!({ data: new Blob(["a"]) });
    await vi.advanceTimersByTimeAsync(4000);
    expect(sent).toHaveLength(1);
    expect(stops).toEqual([{ reason: "slow", ms: 1600 }]);

    FakeRecorder.last!.ondataavailable!({ data: new Blob(["bc"]) });
    const { blob } = await recording.stop();
    expect(blob.size).toBe(3); // every chunk, for the final pass
    expect(sent).toHaveLength(1);
  });

  it("sends no live pass when live text is off", async () => {
    const urls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        urls.push(url);
        return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
      }),
    );
    const recording = await startRecording(
      () => {},
      () => {},
    );
    FakeRecorder.last!.ondataavailable!({ data: new Blob(["a"]) });
    await vi.advanceTimersByTimeAsync(5000);
    await recording.stop();
    expect(urls.filter((u) => u.includes("live=1"))).toEqual([]);
  });
});

describe("live text that comes after the tap", () => {
  /** Counts live passes; each one hears "hi". */
  function countPasses() {
    const passes: number[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (url === "/api/transcribe?live=1") passes.push(performance.now());
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ text: "hi" }),
        });
      }),
    );
    return passes;
  }

  it("records at once, and live text joins when the answer comes", async () => {
    const passes = countPasses();
    let answer: (live: { onWords: () => void }) => void = () => {};
    const live = new Promise<{ onWords: () => void }>((r) => (answer = r));
    const recording = await startRecording(
      () => {},
      () => {},
      live,
    );
    FakeRecorder.last!.ondataavailable!({ data: new Blob(["a"]) });
    await vi.advanceTimersByTimeAsync(300); // the check is still out
    expect(passes).toEqual([]);
    answer({ onWords: () => {} });
    await vi.advanceTimersByTimeAsync(1500);
    expect(passes.length).toBeGreaterThan(0);
    await recording.stop();
  });

  it("sends no live pass when the answer comes after listening ended", async () => {
    const passes = countPasses();
    let answer: (live: { onWords: () => void }) => void = () => {};
    const live = new Promise<{ onWords: () => void }>((r) => (answer = r));
    const recording = await startRecording(
      () => {},
      () => {},
      live,
    );
    FakeRecorder.last!.ondataavailable!({ data: new Blob(["a"]) });
    await recording.stop();
    answer({ onWords: () => {} });
    await vi.advanceTimersByTimeAsync(3000);
    expect(passes).toEqual([]);
  });
});

describe("which failed live pass stops live text", () => {
  /** Every live pass answers with this status and error code, as the route does. */
  async function failWith(status: number, error: string) {
    let passes = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (url === "/api/transcribe?live=1") passes++;
        return Promise.resolve({
          ok: false,
          status,
          json: () => Promise.resolve({ error, message: "no" }),
        });
      }),
    );
    const stops: LiveTextStop[] = [];
    const misses: unknown[] = [];
    const recording = await startRecording(
      () => {},
      () => {},
      {
        onWords: () => {},
        onMiss: (e) => misses.push(e),
        onStop: (why) => stops.push(why),
      },
    );
    FakeRecorder.last!.ondataavailable!({ data: new Blob(["a"]) });
    await vi.advanceTimersByTimeAsync(3500);
    await recording.stop();
    return { passes, stops, misses };
  }

  it("stops on the route's 503 live-off: the model is missing or unreadable", async () => {
    const { passes, stops, misses } = await failWith(503, "live-off");
    expect(passes).toBe(1);
    expect(stops).toEqual([{ reason: "failed", error: expect.any(ApiError) }]);
    expect(stops[0]).toMatchObject({ error: { code: "live-off" } });
    expect(misses).toEqual([]);
  });

  it("tries again after the route's 429 live-busy", async () => {
    const { passes, stops, misses } = await failWith(429, "live-busy");
    expect(passes).toBe(3);
    expect(stops).toEqual([]);
    expect(misses).toHaveLength(3);
  });
});

describe("Ramble's speech against the microphone", () => {
  const FRAME_MS = 16;
  /** Syllables 180 ms on, 120 ms off at `voice` RMS, with `gap` between them. */
  const syllables = (voice: number, gap: number) => (ms: number) =>
    ms % 300 < 180 ? voice : gap;

  /** The visual's level every frame for `ms`: what the scene reads. */
  function frames(ms: number) {
    const out: Level[] = [];
    for (let t = 0; t < ms; t += FRAME_MS) {
      vi.advanceTimersByTime(FRAME_MS);
      out.push(readLevel());
    }
    return out;
  }

  /** Each syllable's top and the middle of each gap, from the fourth syllable. */
  function beats(levels: Level[], read: (l: Level) => number) {
    const at = (ms: number) => Math.round(ms / FRAME_MS) - 1; // frame k reads at (k + 1) frames
    const tops: number[] = [];
    const gaps: number[] = [];
    for (let beat = 900; beat + 300 <= levels.length * FRAME_MS; beat += 300) {
      tops.push(Math.max(...levels.slice(at(beat), at(beat + 180)).map(read)));
      gaps.push(read(levels[at(beat + 240)]));
    }
    return { tops, gaps };
  }

  const pulse = (l: Level) => l.pulse;
  const loud = (l: Level) => l.loud;
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

  async function speaker() {
    const s = createSpeaker();
    void s.say("One sentence.");
    await vi.advanceTimersByTimeAsync(0); // fetch, blob and the audio graph
    started = performance.now();
    const levels = frames(4000);
    s.stop();
    return levels;
  }

  async function microphone() {
    const { recording } = await record();
    const levels = frames(4000);
    recording.cancel();
    return levels;
  }

  it("pulses with syllables through digital-silence gaps, as the microphone does over hiss", async () => {
    // synthesised speech has no room: between syllables the samples are exactly 0
    mic = syllables(0.015, 0);
    const spoken = await speaker();
    mic = syllables(0.015, 0.0004); // the same voice through quiet AirPods
    const heard = await microphone();

    for (const levels of [spoken, heard]) {
      const { tops, gaps } = beats(levels, pulse);
      expect(Math.min(...tops)).toBeGreaterThan(0.9);
      expect(Math.max(...gaps)).toBeLessThan(0.1);
    }
    const said = beats(spoken, loud);
    const mike = beats(heard, loud);
    expect(Math.abs(mean(said.tops) - mean(mike.tops))).toBeLessThan(0.1);
    expect(Math.max(...said.gaps)).toBeLessThan(0.1);
  });

  it("reads louder speech louder, as the microphone does", async () => {
    mic = syllables(0.005, 0);
    const soft = beats(await speaker(), loud).tops;
    mic = syllables(0.05, 0);
    const raised = beats(await speaker(), loud).tops;
    expect(mean(raised) - mean(soft)).toBeGreaterThan(0.3);
  });
});
