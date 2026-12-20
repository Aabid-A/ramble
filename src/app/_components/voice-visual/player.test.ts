// The hologram keeps pace with the real stages and never holds them up.
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { RambleEvent } from "@/lib/rambles";

import { BEAT_MS, FAST_MS, HOLD_MS, pace, type Holo } from "./hologram-beats";
import { createPlayer } from "./player";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const transcription: RambleEvent = {
  type: "transcription",
  audioId: "a",
  text: "um fix the sweep",
  ms: 1,
};
const stage = (name: string, output: unknown): RambleEvent => ({
  type: "stage",
  stage: name,
  output,
  ms: 1,
  events: [],
});
const say = { type: "say", say: "File it?", ramble: {} } as RambleEvent;

it("speeds up when stages run ahead, and skips to the end once drafting returns", () => {
  expect(pace(1, false).wait).toBe(BEAT_MS);
  expect(pace(4, false).wait).toBe(FAST_MS);
  expect(pace(5, true)).toEqual({ skip: 3, wait: FAST_MS });

  const shown: (Holo | null)[] = [];
  const player = createPlayer((h) => shown.push(h));
  player.push(transcription);
  expect(shown.at(-1)?.label).toBe("Tokens"); // the first beat plays at once
  player.push(stage("cleaning", "fix the sweep"));
  player.push(stage("splitting", ["fix the sweep"]));
  player.push(stage("repo-matching", []));
  player.push(stage("issue-matching", []));
  // drafting returned while the hologram was still on "Tokens": it jumps ahead
  player.push(say);
  expect(shown.at(-1)?.label).toBe("Matching repos");
  vi.advanceTimersByTime(FAST_MS * 2);
  expect(shown.at(-1)?.settling).toBe(true);
  vi.advanceTimersByTime(HOLD_MS);
  expect(shown.at(-1)).toBeNull(); // the ring takes its shape again
});

it("drops everything on an error", () => {
  const shown: (Holo | null)[] = [];
  const player = createPlayer((h) => shown.push(h));
  player.push(transcription);
  player.push({ type: "error", message: "no" });
  expect(shown.at(-1)).toBeNull();
});
