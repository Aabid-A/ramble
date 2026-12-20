// Live text: while the owner speaks, the audio so far is transcribed about once a
// second by a small, fast model, and the newest words show under the voice visual.
// Pure scheduling, no I/O: the browser passes in how one pass is run. Only the
// transcription made when listening stops is used for drafting and commands.

/** The words heard so far; the first `confirmed` of them were also in the pass before. */
export type LiveWords = { words: string[]; confirmed: number };

/** Why live text stopped before listening did. */
export type LiveTextStop =
  { reason: "slow"; ms: number } | { reason: "failed"; error: unknown };

export type LiveTextSettings = {
  /** Transcribes the audio so far. Null when there is no audio to send yet. */
  pass: () => Promise<string | null>;
  onWords: (words: LiveWords) => void;
  /** Called once if live text stops for the rest of this recording. */
  onStop?: (why: LiveTextStop) => void;
  /** Time from one pass starting to the next. */
  everyMs?: number;
  /** A pass slower than this stops live text for the rest of the recording. */
  slowMs?: number;
};

export const LIVE_EVERY_MS = 1000;
export const LIVE_SLOW_MS = 1500;

const bare = (word: string) =>
  word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** How many leading words two passes agree on, ignoring case and punctuation. */
export function agreedWords(
  before: readonly string[],
  after: readonly string[],
): number {
  let n = 0;
  while (
    n < before.length &&
    n < after.length &&
    bare(before[n]!) === bare(after[n]!)
  )
    n++;
  return n;
}

/**
 * Runs passes one at a time: the next starts `everyMs` after the last one started,
 * or at once if that one ran longer, so two never overlap. `stop()` drops a pass
 * still running, so its words can't land over the final transcription.
 */
export function startLiveText(settings: LiveTextSettings): {
  stop: () => void;
} {
  const everyMs = settings.everyMs ?? LIVE_EVERY_MS;
  const slowMs = settings.slowMs ?? LIVE_SLOW_MS;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let previous: string[] = [];

  const stopFor = (why: LiveTextStop) => {
    stopped = true;
    settings.onStop?.(why);
  };

  const run = async () => {
    const started = performance.now();
    let text: string | null;
    try {
      text = await settings.pass();
    } catch (error) {
      if (!stopped) stopFor({ reason: "failed", error });
      return;
    }
    if (stopped) return;
    const ms = performance.now() - started;
    if (text !== null) {
      const words = text.split(/\s+/).filter(Boolean);
      settings.onWords({ words, confirmed: agreedWords(previous, words) });
      previous = words;
    }
    if (ms > slowMs) return stopFor({ reason: "slow", ms });
    if (ms >= everyMs) void run();
    else timer = setTimeout(() => void run(), everyMs - ms);
  };

  timer = setTimeout(() => void run(), everyMs);
  return {
    stop: () => {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
