import { describe, expect, it } from "vitest";

import { calm, HOLD, leave, move, step, stirring, type Stir } from "./stir";

const run = (from: Stir, seconds: number) => {
  let s = from;
  for (let t = 0; t < seconds; t += 1 / 60) s = step(s, 1 / 60);
  return s;
};

describe("stir", () => {
  it("is calm until the pointer moves", () => {
    expect(stirring(calm())).toBe(false);
    expect(stirring(run(calm(), 1))).toBe(false);
  });

  it("starts under the pointer and comes in within a fraction of a second", () => {
    const s = move(calm(), 40, -20);
    expect([s.x, s.y]).toEqual([40, -20]);
    expect(run(s, 0.25).power).toBeGreaterThan(0.6);
  });

  it("follows the pointer softly, without snapping", () => {
    let s = run(move(calm(), 0, 0), 0.1);
    s = step(move(s, 100, 0), 1 / 60);
    expect(s.x).toBeGreaterThan(0);
    expect(s.x).toBeLessThan(30);
    s = run(move(s, 100, 0), 0.25);
    expect(s.x).toBeGreaterThan(85);
  });

  it("heals back when the pointer stops", () => {
    const s = run(move(calm(), 0, 0), 0.2);
    expect(stirring(run(s, HOLD))).toBe(true); // a short pause keeps the stir
    const healed = run(s, 6);
    expect(healed.power).toBe(0); // the last frame drawn has no push left in it
    expect(stirring(healed)).toBe(false); // a real stop heals it and lets the ring rest
  });

  it("heals back when the pointer leaves", () => {
    const s = leave(run(move(calm(), 0, 0), 0.2));
    expect(run(s, 0.5).power).toBeLessThan(s.power);
    expect(stirring(run(s, 6))).toBe(false);
  });

  it("starts a new stir where the pointer comes back, not where the last one healed", () => {
    const healed = run(leave(run(move(calm(), -80, 0), 0.2)), 6);
    const back = move(healed, 90, 30);
    expect([back.x, back.y]).toEqual([90, 30]);
  });
});
