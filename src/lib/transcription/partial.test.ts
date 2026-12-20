// The live text scheduler with a fake transcriber on a fake clock: one pass at a
// time, about once a second, stopping for good after a slow pass or a missing model.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { startLiveText, type LiveTextStop, type LiveWords } from "./partial";

/** A fake transcriber: each pass takes `took(n)` ms and says `said(n)`, n from 0. */
function fakeTranscriber(
  took: (n: number) => number,
  said: (n: number) => string | null = (n) =>
    ["one", "one two", "one two three", "one two three four"][n] ?? "more",
) {
  let running = 0;
  const seen = { passes: 0, mostAtOnce: 0, startedAt: [] as number[] };
  const pass = () => {
    const n = seen.passes++;
    seen.startedAt.push(performance.now());
    running++;
    seen.mostAtOnce = Math.max(seen.mostAtOnce, running);
    return new Promise<string | null>((resolve) =>
      setTimeout(() => {
        running--;
        resolve(said(n));
      }, took(n)),
    );
  };
  return { pass, seen };
}

/** The failure no later pass gets past, as the page sees a missing model. */
const noModel = new Error("no model");

function live(pass: () => Promise<string | null>) {
  const words: LiveWords[] = [];
  const stops: LiveTextStop[] = [];
  const misses: unknown[] = [];
  const t0 = performance.now();
  const handle = startLiveText({
    pass,
    onWords: (w) => words.push(w),
    stopsOn: (error) => error === noModel,
    onMiss: (error) => misses.push(error),
    onStop: (why) => stops.push(why),
  });
  return { words, stops, misses, handle, t0 };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("startLiveText", () => {
  it("runs a pass about once a second and shows its words", async () => {
    const t = fakeTranscriber(() => 300);
    const { words, stops, handle, t0 } = live(t.pass);
    await vi.advanceTimersByTimeAsync(999);
    expect(t.seen.passes).toBe(0); // the first second has little to hear
    await vi.advanceTimersByTimeAsync(3200);
    expect(t.seen.startedAt.map((ms) => ms - t0)).toEqual([
      1000, 2000, 3000, 4000,
    ]);
    expect(words.map((w) => w.words.join(" "))).toEqual([
      "one",
      "one two",
      "one two three",
    ]);
    expect(stops).toEqual([]);
    handle.stop();
  });

  it("never stacks a pass on one still running", async () => {
    // 1.2 s passes: slower than the beat, not slow enough to stop
    const t = fakeTranscriber(() => 1200);
    const { stops, handle, t0 } = live(t.pass);
    await vi.advanceTimersByTimeAsync(6000);
    expect(t.seen.mostAtOnce).toBe(1);
    // each starts the moment the last one ends
    expect(t.seen.startedAt.map((ms) => ms - t0)).toEqual([
      1000, 2200, 3400, 4600, 5800,
    ]);
    expect(stops).toEqual([]);
    handle.stop();
  });

  it("stops for the rest of the recording after a pass slower than 1.5 s", async () => {
    const t = fakeTranscriber((n) => (n === 1 ? 1600 : 200));
    const { words, stops } = live(t.pass);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(t.seen.passes).toBe(2);
    expect(stops).toEqual([{ reason: "slow", ms: 1600 }]);
    // the slow pass's words still show; nothing comes after them
    expect(words.at(-1)?.words).toEqual(["one", "two"]);
  });

  it("stops when the model is missing, and says why once", async () => {
    let n = 0;
    const { words, stops } = live(() =>
      n++ === 0 ? Promise.resolve("hello") : Promise.reject(noModel),
    );
    await vi.advanceTimersByTimeAsync(10_000);
    expect(n).toBe(2);
    expect(words).toHaveLength(1);
    expect(stops).toEqual([{ reason: "failed", error: noModel }]);
  });

  it("tries again on the next beat after a busy or failed pass", async () => {
    // the server is still finishing the last recording's pass, then whisper trips once
    const busy = new Error("live-busy");
    const broke = new Error("whisper-failed");
    const answers = [busy, broke, "hello", "hello there"];
    let n = 0;
    const { words, stops, misses, handle } = live(() => {
      const a = answers[n++] ?? "hello there";
      return typeof a === "string" ? Promise.resolve(a) : Promise.reject(a);
    });
    await vi.advanceTimersByTimeAsync(4100);
    expect(n).toBe(4); // one a second, as if nothing failed
    expect(misses).toEqual([busy, broke]);
    expect(stops).toEqual([]);
    expect(words.map((w) => w.words.join(" "))).toEqual([
      "hello",
      "hello there",
    ]);
    handle.stop();
  });

  it("drops a pass still running when listening stops", async () => {
    const t = fakeTranscriber(() => 800);
    const { words, stops, handle } = live(t.pass);
    await vi.advanceTimersByTimeAsync(1500); // the first pass is half done
    handle.stop();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(t.seen.passes).toBe(1);
    expect(words).toEqual([]); // it can't land over the final transcription
    expect(stops).toEqual([]);
  });

  it("keeps going, showing nothing, while there is no audio to send", async () => {
    const t = fakeTranscriber(
      () => 0,
      (n) => (n < 2 ? null : "hi"),
    );
    const { words, handle } = live(t.pass);
    await vi.advanceTimersByTimeAsync(3100);
    expect(t.seen.passes).toBe(3);
    expect(words).toEqual([{ words: ["hi"], sure: [false] }]);
    handle.stop();
  });

  it("marks the words the pass before also heard as confirmed", async () => {
    const said = ["Smooth the", "smooth the cursor", "Smooth, the curse or"];
    const t = fakeTranscriber(
      () => 100,
      (n) => said[n] ?? null,
    );
    const { words, handle } = live(t.pass);
    await vi.advanceTimersByTimeAsync(3500);
    expect(words.map((w) => w.sure)).toEqual([
      [false, false],
      [true, true, false],
      [true, true, false, false],
    ]);
    handle.stop();
  });

  it("dims only a reworded word, not the words after it", async () => {
    // two real passes of the small model, a second apart
    const said = [
      "The airmass cursor jumps when eye pinch, so it should",
      "The MS cursor jumps when I pinch, so it should hold still until",
    ];
    const t = fakeTranscriber(
      () => 300,
      (n) => said[n] ?? null,
    );
    const { words, handle } = live(t.pass);
    await vi.advanceTimersByTimeAsync(2500);
    // "MS" and "I" were reworded and "hold still until" is new; nothing else dims
    const last = words.at(-1)!;
    expect(last.words.filter((_, i) => !last.sure[i])).toEqual([
      "MS",
      "I",
      "hold",
      "still",
      "until",
    ]);
    handle.stop();
  });
});
