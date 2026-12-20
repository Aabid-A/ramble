// How loud the voice the visual follows is right now, 0 to 1: the microphone while
// listening, Ramble's own speech while speaking. audio.ts plugs a source in and out.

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

/** Root-mean-square loudness of an analyser's latest samples, scaled to 0..1 for speech. */
export function analyserLevel(analyser: AnalyserNode): () => number {
  const samples = new Float32Array(analyser.fftSize);
  return () => {
    analyser.getFloatTimeDomainData(samples);
    let sum = 0;
    for (const s of samples) sum += s * s;
    return toLevel(Math.sqrt(sum / samples.length));
  };
}

/** Speech sits around 0.02 to 0.2 RMS; this maps it onto 0..1 with room at the top. */
export function toLevel(rms: number): number {
  return Math.min(1, Math.max(0, (rms - 0.008) * 7));
}
