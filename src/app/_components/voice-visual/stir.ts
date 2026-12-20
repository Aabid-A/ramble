// The pointer's stir: a soft local push that follows a mouse or pen over the ring and
// heals back into the shape when it leaves or stops. Pure, so it is tested without a
// GPU; scene.ts feeds it to the shader, which pushes particles aside in screen space.

export type Stir = {
  /** Where the stir is, in CSS pixels from the canvas centre, y up; it trails the pointer. */
  x: number;
  y: number;
  toX: number;
  toY: number;
  /** How hard it pushes, 0..1. */
  power: number;
  /** Seconds the pointer counts as moving after its last move. */
  hold: number;
};

/** How long a pointer that has stopped still stirs, in seconds. */
export const HOLD = 0.3;
/** Per-second rates: the stir comes in quickly, heals slowly, and trails the pointer. */
const RISE = 5;
const HEAL = 1.8;
const FOLLOW = 9;
const NEAR = 1e-3;

export const calm = (): Stir => ({
  x: 0,
  y: 0,
  toX: 0,
  toY: 0,
  power: 0,
  hold: 0,
});

/** The pointer moved to (x, y) over the visual. */
export function move(s: Stir, x: number, y: number): Stir {
  const fresh = s.power < NEAR; // a new stir starts under the pointer, not where the last one healed
  return {
    x: fresh ? x : s.x,
    y: fresh ? y : s.y,
    toX: x,
    toY: y,
    power: s.power,
    hold: HOLD,
  };
}

/** The pointer left the visual, or the scene stopped listening to it. */
export function leave(s: Stir): Stir {
  return { ...s, hold: 0 };
}

/** Eases the stir over `dt` seconds. */
export function step(s: Stir, dt: number): Stir {
  const moving = s.hold > 0;
  const k = 1 - Math.exp(-dt * (moving ? RISE : HEAL));
  const f = 1 - Math.exp(-dt * FOLLOW);
  const power = s.power + ((moving ? 1 : 0) - s.power) * k;
  return {
    x: s.x + (s.toX - s.x) * f,
    y: s.y + (s.toY - s.y) * f,
    toX: s.toX,
    toY: s.toY,
    // healed means exactly 0: even a sliver of push shows on the dense, additive ring
    power: !moving && power < NEAR ? 0 : power,
    hold: Math.max(0, s.hold - dt),
  };
}

/** True while there is a stir to draw; a healed stir lets the ring rest. */
export function stirring(s: Stir): boolean {
  return s.hold > 0 || s.power > 0;
}
