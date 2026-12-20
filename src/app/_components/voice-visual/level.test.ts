import { describe, expect, it } from "vitest";

import {
  adaptiveLevel,
  HINT_AFTER_MS,
  showHint,
  speechLevel,
  startHint,
  stepHint,
  type Hint,
} from "./level";

const FRAME = 1 / 60;

/** A seeded wobble, so the inputs look like a real room and the test is repeatable. */
function wobble(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

/** RMS per frame: `noise` with ±30% jitter, and syllables of `speech` 180 ms on, 120 ms off
 *  from `talkFrom` seconds. */
function input(noise: number, speech: number, seconds: number, talkFrom = 1) {
  const r = wobble(7);
  const out: number[] = [];
  for (let t = 0; t < seconds; t += FRAME) {
    const jitter = 0.7 + 0.6 * r();
    const talking = t >= talkFrom && (t - talkFrom) % 0.3 < 0.18;
    out.push(talking ? speech * jitter : noise * jitter);
  }
  return out;
}

const levels = (rms: number[]) => {
  const meter = adaptiveLevel();
  return rms.map((x) => meter.next(x, FRAME));
};
const pulses = (rms: number[]) => levels(rms).map((l) => l.pulse);
const louds = (rms: number[]) => levels(rms).map((l) => l.loud);

describe("pulse", () => {
  it("brings a quiet headset to the top on speech", () => {
    // AirPods: a very quiet room and speech around 0.015 RMS
    const out = pulses(input(0.0004, 0.015, 4));
    expect(Math.max(...out.slice(60))).toBeGreaterThan(0.9);
  });

  it("brings a loud built-in mic to the top on speech, not past it", () => {
    const out = pulses(input(0.006, 0.3, 4));
    expect(Math.max(...out.slice(60))).toBeGreaterThan(0.9);
    expect(Math.max(...out)).toBeLessThanOrEqual(1);
  });

  it("pulses with syllables: each gap between them drops back near zero", () => {
    const out = pulses(input(0.0004, 0.015, 4));
    // the gap after the third syllable: 250 ms into its 300 ms beat
    const gap = out[Math.round((1 + 0.6 + 0.25) / FRAME)];
    expect(gap).toBeLessThan(0.1);
  });

  it("keeps a noise-only input low, quiet room or loud, on both readings", () => {
    for (const noise of [0.0004, 0.003, 0.02]) {
      const out = levels(input(noise, noise, 6));
      expect(Math.max(...out.map((l) => l.pulse))).toBeLessThan(0.15);
      expect(Math.max(...out.map((l) => l.loud))).toBeLessThan(0.15);
    }
  });

  it("doesn't just multiply: the same speech reads lower in a louder room", () => {
    const quietRoom = pulses(input(0.0004, 0.01, 4));
    const loudRoom = pulses(input(0.003, 0.01, 4));
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(mean(loudRoom.slice(60))).toBeLessThan(mean(quietRoom.slice(60)));
  });

  it("learns nothing from digital silence, as in a Bluetooth switch-over", () => {
    const meter = adaptiveLevel();
    for (let i = 0; i < 60; i++)
      expect(meter.next(0, FRAME)).toEqual({ pulse: 0, loud: 0 });
    // the headset arrives: its hiss is the floor, not a voice
    const hiss = input(0.002, 0.002, 2).map((x) => meter.next(x, FRAME));
    expect(Math.max(...hiss.map((l) => l.pulse))).toBeLessThan(0.15);
    expect(Math.max(...hiss.map((l) => l.loud))).toBeLessThan(0.15);
  });

  it("reaches the top soon when speech is the very first sound it hears", () => {
    // AirPods after a Bluetooth gap: digital silence, then a word on the first live frame
    const meter = adaptiveLevel();
    for (let i = 0; i < 30; i++) meter.next(0, FRAME);
    const out = input(0.0004, 0.015, 3, 0).map(
      (x) => meter.next(x, FRAME).pulse,
    );
    // every syllable after the first second still reaches the top
    for (let beat = 1; beat < 3; beat += 0.3) {
      const syllable = out.slice(
        Math.round(beat / FRAME),
        Math.round((beat + 0.18) / FRAME),
      );
      expect(Math.max(...syllable)).toBeGreaterThan(0.9);
    }
  });
});

describe("Ramble's speech", () => {
  /** Syllables of `speech` 180 ms on, 120 ms off from the start, with exact digital
   *  silence between them, as synthesised speech has. */
  const said = (speech: number) => input(0, speech, 4, 0);

  it("pulses with syllables through digital silence, where the mic's meter learns nothing", () => {
    const speech = speechLevel();
    const out = said(0.015).map((x) => speech.next(x, FRAME));
    const mic = adaptiveLevel();
    const deaf = said(0.015).map((x) => mic.next(x, FRAME));
    for (let beat = 0.9; beat < 3.6; beat += 0.3) {
      const top = out.slice(
        Math.round(beat / FRAME),
        Math.round((beat + 0.18) / FRAME),
      );
      expect(Math.max(...top.map((l) => l.pulse))).toBeGreaterThan(0.9);
      expect(out[Math.round((beat + 0.24) / FRAME)]).toEqual({
        pulse: 0,
        loud: 0,
      });
    }
    expect(Math.max(...deaf.slice(60).map((l) => l.pulse))).toBeLessThan(0.15);
  });
});

describe("loudness", () => {
  /** The mean of each syllable's loudest frame after the first second: how loud the
   *  ring reads on that voice. */
  const syllableLoud = (speech: number) => {
    const out = louds(input(0.0004, speech, 4));
    const tops: number[] = [];
    for (let beat = 1; beat < 3.9; beat += 0.3)
      tops.push(
        Math.max(
          ...out.slice(
            Math.round(beat / FRAME),
            Math.round((beat + 0.18) / FRAME),
          ),
        ),
      );
    return tops.reduce((a, b) => a + b, 0) / tops.length;
  };

  it("reads soft, normal and raised speech in one room as rising, well apart", () => {
    const normal = 0.01;
    const db10 = Math.sqrt(10); // 10 dB in RMS
    const soft = syllableLoud(normal / db10);
    const said = syllableLoud(normal);
    const raised = syllableLoud(normal * db10);
    expect(said - soft).toBeGreaterThanOrEqual(0.15);
    expect(raised - said).toBeGreaterThanOrEqual(0.15);
    expect(raised).toBeLessThanOrEqual(1);
  });

  it("is not normalised: quiet AirPods speech pulses to the top but reads soft", () => {
    const out = levels(input(0.0004, 0.015, 4)).slice(60);
    expect(Math.max(...out.map((l) => l.pulse))).toBeGreaterThan(0.9);
    expect(Math.max(...out.map((l) => l.loud))).toBeLessThan(0.9);
  });
});

describe("silence hint", () => {
  const run = (hint: Hint, level: number, ms: number) => {
    for (let t = 0; t < ms; t += 100) hint = stepHint(hint, level, 100);
    return hint;
  };

  it("shows after 2 s of near silence from the start, not before", () => {
    expect(showHint(run(startHint(), 0.05, HINT_AFTER_MS - 100))).toBe(false);
    expect(showHint(run(startHint(), 0.05, HINT_AFTER_MS))).toBe(true);
  });

  it("clears as soon as a voice arrives", () => {
    const waiting = run(startHint(), 0, 3000);
    expect(showHint(waiting)).toBe(true);
    expect(showHint(stepHint(waiting, 0.6, 100))).toBe(false);
  });

  it("never shows for a pause once the voice has been heard", () => {
    const heard = stepHint(startHint(), 0.6, 100);
    expect(showHint(run(heard, 0, 10_000))).toBe(false);
  });
});
