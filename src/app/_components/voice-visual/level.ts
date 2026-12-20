// How loud the voice the visual follows is right now: the microphone while listening,
// Ramble's own speech while speaking. audio.ts plugs a source in and out.
//
// Both readings start from the room's noise floor, tracked in decibels, so the room's
// own hiss stays at the bottom. They differ in the top:
// - `pulse` places each moment between the floor and a running peak. A quiet headset
//   and a loud built-in mic both reach 1 on every syllable, so the particles move.
// - `loud` is the decibels above the floor on a fixed scale, never normalised, so a
//   raised voice reads higher than a soft one. The ring swells and brightens with it.

/** The voice right now, each part 0..1. */
export type Level = {
  /** Syllables against the voice's own range: drives the particles' movement. */
  pulse: number;
  /** How loud, on a fixed scale above the floor: drives the swell and brightness. */
  loud: number;
};

export const SILENT: Level = { pulse: 0, loud: 0 };

let source: (() => Level) | null = null;

/** Sets what the visual listens to. */
export function setLevelSource(next: () => Level) {
  source = next;
}

/** Unplugs `from`, if it is still the one plugged in. */
export function clearLevelSource(from: () => Level) {
  if (source === from) source = null;
}

/** The current level, silent when no source is set. */
export function readLevel(): Level {
  return source ? source() : SILENT;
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
/** `loud` reaches 1 this far above the floor, in dB: a raised voice close to the mic. */
const LOUD_TOP_DB = 40;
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
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

type Meter = {
  /** Feeds the latest RMS, `dt` seconds after the last; returns the level. */
  next(rms: number, dt: number): Level;
};

/** A quiet room's hiss, -68 dB: the room Ramble's own speech is given. */
const QUIET_ROOM_RMS = 4e-4;

/** An adaptive level: learns the floor and peak of whatever input it is fed. Digital
 *  silence teaches it nothing, unless `silenceRms` names the RMS it stands for. */
export function adaptiveLevel({
  silenceRms,
}: { silenceRms?: number } = {}): Meter {
  let floor: number | null = null;
  let peak = 0;
  return {
    next(input, dt) {
      const rms = input < DEAD_RMS ? silenceRms : input;
      if (rms === undefined) return SILENT;
      const now = db(rms);
      if (floor === null) {
        // The first sound may be noise or a word, so it is only the loudest heard yet.
        // If it was a word, the floor falls to the room in the next gap and the word
        // stays the top; a guess above it would hold quiet speech at half for seconds.
        floor = now;
        peak = now;
        return SILENT;
      }
      if (now < floor)
        floor += (now - floor) * (1 - Math.exp(-dt / FLOOR_FALL_S));
      else floor = Math.min(now, floor + FLOOR_RISE_DB_S * dt);
      peak = Math.max(now, peak - PEAK_FALL_DB_S * dt);
      // the span applies here, not to the stored peak, so a floor still sitting on a
      // first word can't lift the peak above it
      const top = Math.max(peak, floor + MIN_SPAN_DB);
      const above = now - floor - GATE_DB;
      return {
        pulse: clamp01(above / (top - floor - GATE_DB)),
        loud: clamp01(above / (LOUD_TOP_DB - GATE_DB)),
      };
    },
  };
}

/** The level of Ramble's own speech. Synthesised speech has no room noise: between words
 *  its samples are exactly 0, so a meter that ignores digital silence would learn its
 *  floor from the speech itself and read it as noise. Here that silence counts as a quiet
 *  room, so the speech reads as the owner's voice does through a quiet headset. */
export const speechLevel = () => adaptiveLevel({ silenceRms: QUIET_ROOM_RMS });

/** The adaptive level of an analyser's latest samples. Pass a meter to keep what it has
 *  learned across sources, as Ramble's speech does from one sentence to the next. */
export function analyserLevel(
  analyser: AnalyserNode,
  meter: Meter = adaptiveLevel(),
): () => Level {
  const samples = new Float32Array(analyser.fftSize);
  let last: number | null = null;
  let level = SILENT;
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
/** A pulse at or above this counts as a voice arriving. */
const VOICED = 0.2;

export type Hint = { quietMs: number; heard: boolean };

export const startHint = (): Hint => ({ quietMs: 0, heard: false });

/** Steps the hint on by `dtMs` given the pulse now. Once a voice has been heard it stays
 *  heard: a pause mid-ramble is not a microphone problem. */
export function stepHint(hint: Hint, pulse: number, dtMs: number): Hint {
  if (hint.heard) return hint;
  if (pulse >= VOICED) return { quietMs: 0, heard: true };
  return { quietMs: hint.quietMs + dtMs, heard: false };
}

/** True while "Can't hear you yet" should show. */
export const showHint = (hint: Hint): boolean =>
  !hint.heard && hint.quietMs >= HINT_AFTER_MS;
