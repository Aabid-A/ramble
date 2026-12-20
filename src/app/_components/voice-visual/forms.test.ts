import { describe, expect, it } from "vitest";

import { atRest, ease, EMBER, formFor, type Form } from "./forms";

/** A voice whose pulse and loudness are both `x`. */
const v = (x: number) => ({ pulse: x, loud: x });

const settle = (from: Form, to: Form, seconds: number) => {
  let f = from;
  for (let t = 0; t < seconds; t += 1 / 60) f = ease(f, to, 1 / 60);
  return f;
};

describe("forms", () => {
  it("reads at a glance: each state differs from the others in what it shows", () => {
    const idle = formFor("idle", v(0));
    const listening = formFor("listening", v(0));
    const thinking = formFor("thinking", v(0));
    const speaking = formFor("speaking", v(0));
    expect(listening.heat).toBe(1); // orange only while you're heard
    expect([idle, thinking, speaking].map((f) => f.heat)).toEqual([
      EMBER,
      EMBER,
      EMBER,
    ]);
    expect(thinking.think).toBe(1);
    expect(speaking.speak).toBeGreaterThan(0);
    expect(idle.pace).toBe(0);
  });

  it("is stirred by the level while listening and speaking", () => {
    expect(formFor("listening", v(1)).amp).toBeGreaterThan(
      formFor("listening", v(0)).amp * 5,
    );
    expect(formFor("speaking", v(1)).speak).toBeGreaterThan(
      formFor("speaking", v(0)).speak * 3,
    );
    expect(formFor("idle", v(1))).toEqual(formFor("idle", v(0)));
  });

  it("swells and brightens with the voice, the owner's and Ramble's alike", () => {
    for (const state of ["listening", "speaking"] as const) {
      expect(formFor(state, v(1)).glow).toBeGreaterThan(0.9);
      expect(formFor(state, v(0)).glow).toBe(0);
    }
    expect(formFor("thinking", v(1)).glow).toBe(0);
  });

  it("moves with the pulse and swells with the loudness, apart", () => {
    // quiet AirPods: every syllable pulses to the top, but the voice itself is soft
    const soft = formFor("listening", { pulse: 1, loud: 0.3 });
    expect(soft.amp).toBe(formFor("listening", v(1)).amp);
    expect(soft.glow).toBe(0.3);
    const ramble = formFor("speaking", { pulse: 1, loud: 0.3 });
    expect(ramble.speak).toBe(formFor("speaking", v(1)).speak);
    expect(ramble.glow).toBe(0.3);
  });

  it("meets a syllable within 100 ms and settles within about half a second", () => {
    const calm = formFor("listening", v(0));
    const loud = formFor("listening", v(1));
    const word = settle(calm, loud, 0.1);
    // within 100 ms, at least 90% of the way to the voice's form
    expect(word.amp - calm.amp).toBeGreaterThan(0.9 * (loud.amp - calm.amp));
    expect(word.glow).toBeGreaterThan(0.9);
    const after = settle(word, calm, 0.5);
    expect(after.amp).toBeLessThan(calm.amp + 0.05);
    expect(after.glow).toBeLessThan(0.05);
  });

  it("heals back to near-still after the voice stops", () => {
    const full = formFor("listening", v(1)).amp;
    const loud = settle(formFor("idle", v(0)), formFor("listening", v(1)), 0.2);
    expect(loud.amp).toBeGreaterThan(0.95 * full); // a syllable shows at once
    const quiet = settle(loud, formFor("listening", v(0)), 1);
    expect(quiet.amp).toBeLessThan(0.1);
  });

  it("comes to rest in idle so nothing is drawn, and not before", () => {
    const idle = formFor("idle", v(0));
    const from = formFor("speaking", v(0.5));
    expect(atRest(from, idle)).toBe(false);
    expect(atRest(settle(from, idle, 0.2), idle)).toBe(false);
    expect(atRest(settle(from, idle, 4), idle)).toBe(true);
    expect(atRest(formFor("listening", v(0)), formFor("listening", v(0)))).toBe(
      false,
    );
  });
});
