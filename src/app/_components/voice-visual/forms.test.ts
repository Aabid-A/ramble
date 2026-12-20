import { describe, expect, it } from "vitest";

import { atRest, ease, EMBER, formFor, type Form } from "./forms";

const settle = (from: Form, to: Form, seconds: number) => {
  let f = from;
  for (let t = 0; t < seconds; t += 1 / 60) f = ease(f, to, 1 / 60);
  return f;
};

describe("forms", () => {
  it("reads at a glance: each state differs from the others in what it shows", () => {
    const idle = formFor("idle", 0);
    const listening = formFor("listening", 0);
    const thinking = formFor("thinking", 0);
    const speaking = formFor("speaking", 0);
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
    expect(formFor("listening", 1).amp).toBeGreaterThan(
      formFor("listening", 0).amp * 5,
    );
    expect(formFor("speaking", 1).speak).toBeGreaterThan(
      formFor("speaking", 0).speak * 3,
    );
    expect(formFor("idle", 1)).toEqual(formFor("idle", 0));
  });

  it("heals back to near-still after the voice stops", () => {
    const loud = settle(formFor("idle", 0), formFor("listening", 1), 0.2);
    expect(loud.amp).toBeGreaterThan(0.9); // a syllable shows at once
    const quiet = settle(loud, formFor("listening", 0), 1);
    expect(quiet.amp).toBeLessThan(0.1);
  });

  it("comes to rest in idle so nothing is drawn, and not before", () => {
    const idle = formFor("idle", 0);
    const from = formFor("speaking", 0.5);
    expect(atRest(from, idle)).toBe(false);
    expect(atRest(settle(from, idle, 0.2), idle)).toBe(false);
    expect(atRest(settle(from, idle, 4), idle)).toBe(true);
    expect(atRest(formFor("listening", 0), formFor("listening", 0))).toBe(
      false,
    );
  });
});
