// How loud the voice the visual follows is right now, 0 to 1: the microphone while
// listening, Ramble's own speech while speaking. audio.ts plugs a source in and out.
//
// The level adapts to the input instead of using a fixed scale: it tracks the room's
// noise floor and a running peak, both in decibels, and places each moment between
// them. A quiet headset and a loud built-in mic both reach the top on speech, and the
// room's own hiss stays at the bottom.

let source: (() => number) | null = null;

/** Sets what the visual listens to. */
export function setLevelSource(next: () => number) {
  source = next;
}

/** Unplugs `from`, if it is still the one plugged in. */
export function clearLevelSource(from: () => number) {
  if (source === from) source = null;
}

/** The current level, 0 when no source is set. */
export function readLevel(): number {
  return source ? source() : 0;
}

/** Root-mean-square loudness of a block of samples. */
export function rmsOf(samples: Float32Array): number {
  let sum = 0;
  for (const s of samples) sum += s * s;
  return Math.sqrt(sum / samples.length);
}

/** Below this RMS (-80 dB) the input is digital silence, as in a Bluetooth switch-over:
 *  nothing to learn the room from. */
const DEAD_RMS = 1e-4;
/** How far above the floor a sound must be before it counts at all, in dB. */
const GATE_DB = 6;
/** The top of the range never sits closer than this to the floor, so a quiet room's hiss
 *  can't be stretched to the full range. */
const MIN_SPAN_DB = 22;
/** The floor drops to a quieter moment almost at once and climbs back slowly, so speech
 *  never lifts it far. In seconds, and dB per second. */
const FLOOR_FALL_S = 0.05;
const FLOOR_RISE_DB_S = 3;
/** The peak jumps to a louder moment and sinks back at this many dB per second. */
const PEAK_FALL_DB_S = 4;

const db = (rms: number) => 20 * Math.log10(rms);

export type Meter = {
  /** Feeds the latest RMS, `dt` seconds after the last; returns the level 0..1. */
  next(rms: number, dt: number): number;
};

/** An adaptive level: learns the floor and peak of whatever input it is fed. */
export function adaptiveLevel(): Meter {
  let floor: number | null = null;
  let peak = 0;
  return {
    next(rms, dt) {
      if (rms < DEAD_RMS) return 0;
      const now = db(rms);
      if (floor === null) {
        // The first sound may be noise or a word, so it is only the loudest heard yet.
        // If it was a word, the floor falls to the room in the next gap and the word
        // stays the top; a guess above it would hold quiet speech at half for seconds.
        floor = now;
        peak = now;
        return 0;
      }
      if (now < floor)
        floor += (now - floor) * (1 - Math.exp(-dt / FLOOR_FALL_S));
      else floor = Math.min(now, floor + FLOOR_RISE_DB_S * dt);
      peak = Math.max(now, peak - PEAK_FALL_DB_S * dt);
      // the span applies here, not to the stored peak, so a floor still sitting on a
      // first word can't lift the peak above it
      const top = Math.max(peak, floor + MIN_SPAN_DB);
      const level = (now - floor - GATE_DB) / (top - floor - GATE_DB);
      return Math.min(1, Math.max(0, level));
    },
  };
}

/** The adaptive level of an analyser's latest samples. Pass a meter to keep what it has
 *  learned across sources, as Ramble's speech does from one sentence to the next. */
export function analyserLevel(
  analyser: AnalyserNode,
  meter: Meter = adaptiveLevel(),
): () => number {
  const samples = new Float32Array(analyser.fftSize);
  let last: number | null = null;
  let level = 0;
  return () => {
    const now = performance.now();
    if (last !== null && now - last < 4) return level; // read twice in one frame
    const dt = last === null ? 0 : Math.min((now - last) / 1000, 0.25);
    last = now;
    analyser.getFloatTimeDomainData(samples);
    level = meter.next(rmsOf(samples), dt);
    return level;
  };
}

/** After this long with no voice since listening started, the screen asks to check the mic. */
export const HINT_AFTER_MS = 2000;
/** A level at or above this counts as a voice arriving. */
export const VOICED = 0.2;

export type Hint = { quietMs: number; heard: boolean };

export const startHint = (): Hint => ({ quietMs: 0, heard: false });

/** Steps the hint on by `dtMs` given the level now. Once a voice has been heard it stays
 *  heard: a pause mid-ramble is not a microphone problem. */
export function stepHint(hint: Hint, level: number, dtMs: number): Hint {
  if (hint.heard) return hint;
  if (level >= VOICED) return { quietMs: 0, heard: true };
  return { quietMs: hint.quietMs + dtMs, heard: false };
}

/** True while "Can't hear you yet" should show. */
export const showHint = (hint: Hint): boolean =>
  !hint.heard && hint.quietMs >= HINT_AFTER_MS;
