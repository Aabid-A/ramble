// The four forms of the ring and how it eases between them. Pure, so it is tested
// without a GPU; scene.ts feeds the result to the shader as uniforms.

import { SILENT, type Level } from "./level";

export type VisualState = "idle" | "listening" | "thinking" | "speaking";

/** What the shader draws. */
export type Form = {
  /** How far the voice stirs the particles off the ring. */
  amp: number;
  /** Share of particles glowing orange: 1 while you're heard, the ember otherwise. */
  heat: number;
  /** Ordered waves running round the ring while Ramble speaks. */
  speak: number;
  /** The ring drawn tight with a bright head orbiting it while Ramble thinks. */
  think: number;
  /** How fast the ring's own time runs; 0 is still. */
  pace: number;
  /** How loud the voice is right now, on a fixed scale: the ring swells and brightens
   *  with it, for the owner's voice and Ramble's alike. The one cue left under reduced
   *  motion. */
  glow: number;
};

/** Orange ember left in the ring when nobody is being heard (direction A). */
export const EMBER = 0.28;

/** The form each state settles to, given the voice it follows: its pulse moves the
 *  particles, its loudness swells and brightens the ring. */
export function formFor(state: VisualState, level: Level = SILENT): Form {
  const { pulse, loud } = level;
  switch (state) {
    case "listening":
      return {
        amp: 0.06 + 0.55 * pulse,
        heat: 1,
        speak: 0,
        think: 0,
        pace: 1,
        glow: loud,
      };
    case "thinking":
      return { amp: 0.02, heat: EMBER, speak: 0, think: 1, pace: 0.7, glow: 0 };
    case "speaking":
      return {
        amp: 0.02,
        heat: EMBER,
        speak: 0.2 + 0.8 * pulse,
        think: 0,
        pace: 1,
        glow: loud,
      };
    default:
      return { amp: 0.02, heat: EMBER, speak: 0, think: 0, pace: 0, glow: 0 };
  }
}

/** Per-second rates: a fading voice heals within a quarter second, so the gap between
 *  syllables shows and silence settles; forms change in about half a second. */
const RATE: Record<keyof Form, number> = {
  amp: 12,
  heat: 6,
  speak: 12,
  think: 4,
  pace: 3,
  glow: 12,
};
/** What follows the voice: met at ATTACK as it rises, so a syllable shows within 100 ms. */
const VOICE = new Set<keyof Form>(["amp", "speak", "glow"]);
const ATTACK = 30;

/** Eases `now` toward `target` over `dt` seconds. */
export function ease(now: Form, target: Form, dt: number): Form {
  const out = { ...now };
  for (const key of Object.keys(RATE) as (keyof Form)[]) {
    const rising = VOICE.has(key) && target[key] > now[key];
    const k = 1 - Math.exp(-dt * (rising ? ATTACK : RATE[key]));
    out[key] = now[key] + (target[key] - now[key]) * k;
  }
  return out;
}

const NEAR = 1e-3;

/** True when the form has settled and its time has stopped: nothing left to draw. */
export function atRest(now: Form, target: Form): boolean {
  if (target.pace > 0 || now.pace > NEAR) return false;
  return (Object.keys(RATE) as (keyof Form)[]).every(
    (key) => Math.abs(now[key] - target[key]) < NEAR,
  );
}
