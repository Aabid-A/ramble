// The four forms of the ring and how it eases between them. Pure, so it is tested
// without a GPU; scene.ts feeds the result to the shader as uniforms.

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
};

/** Orange ember left in the ring when nobody is being heard (direction A). */
export const EMBER = 0.28;

/** The form each state settles to, given the voice level 0..1 it follows. */
export function formFor(state: VisualState, level: number): Form {
  switch (state) {
    case "listening":
      return { amp: 0.08 + 0.9 * level, heat: 1, speak: 0, think: 0, pace: 1 };
    case "thinking":
      return { amp: 0.02, heat: EMBER, speak: 0, think: 1, pace: 0.7 };
    case "speaking":
      return {
        amp: 0.02,
        heat: EMBER,
        speak: 0.2 + 0.8 * level,
        think: 0,
        pace: 1,
      };
    default:
      return { amp: 0.02, heat: EMBER, speak: 0, think: 0, pace: 0 };
  }
}

/** Per-second rates: a voice arrives fast and heals slowly; forms change in about half a second. */
const RATE: Record<keyof Form, number> = {
  amp: 6,
  heat: 6,
  speak: 6,
  think: 4,
  pace: 3,
};
/** A rising voice is met at this rate, so a syllable shows at once. */
const ATTACK = 30;

/** Eases `now` toward `target` over `dt` seconds. */
export function ease(now: Form, target: Form, dt: number): Form {
  const out = { ...now };
  for (const key of Object.keys(RATE) as (keyof Form)[]) {
    const rising = (key === "amp" || key === "speak") && target[key] > now[key];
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
