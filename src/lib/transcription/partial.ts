// Live text: while the owner speaks, the audio so far is transcribed about once a
// second by a small, fast model, and the newest words show under the voice visual.
// Pure scheduling, no I/O: the browser passes in how one pass is run. Only the
// transcription made when listening stops is used for drafting and commands.

/** The words heard so far; the first `confirmed` of them the pass before heard too. */
export type LiveWords = { words: string[]; confirmed: number };

/** Why live text stopped before listening did. */
export type LiveTextStop =
  { reason: "slow"; ms: number } | { reason: "failed"; error: unknown };

type LiveTextSettings = {
  /** Transcribes the audio so far. Null when there is no audio to send yet. */
  pass: () => Promise<string | null>;
  onWords: (words: LiveWords) => void;
  /** Called once if live text stops before listening does. */
  onStop?: (why: LiveTextStop) => void;
};

/** Time from one pass starting to the next. */
const EVERY_MS = 1000;
/** A pass slower than this stops live text until listening starts again. */
const SLOW_MS = 1500;

const bare = (word: string) =>
  word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/**
 * How many of `after`'s words the pass before heard too. The small model often
 * rewords an early word between passes ("airmass", then "airmask"), so the words
 * up to where the last pass ended count as heard twice, found by its last word
 * near the same place. Without that anchor, only the leading words both share.
 */
function heardTwice(before: readonly string[], after: readonly string[]) {
  let shared = 0;
  while (
    shared < before.length &&
    shared < after.length &&
    bare(before[shared]!) === bare(after[shared]!)
  )
    shared++;
  const last = before.length > 0 ? bare(before[before.length - 1]!) : "";
  if (last === "") return shared;
  // within 2 words either side of where the last pass ended
  const from = Math.min(after.length, before.length + 2) - 1;
  for (let i = from; i >= Math.max(shared, before.length - 3); i--) {
    if (bare(after[i]!) === last) return i + 1;
  }
  return shared;
}

/**
 * Runs passes one at a time: the next starts a second after the last one started,
 * or at once if that one ran longer, so two never overlap. `stop()` drops a pass
 * still running, so its words can't land over the final transcription.
 */
export function startLiveText(settings: LiveTextSettings): {
  stop: () => void;
} {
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
      settings.onWords({ words, confirmed: heardTwice(previous, words) });
      previous = words;
    }
    if (ms > SLOW_MS) return stopFor({ reason: "slow", ms });
    if (ms >= EVERY_MS) void run();
    else timer = setTimeout(() => void run(), EVERY_MS - ms);
  };

  timer = setTimeout(() => void run(), EVERY_MS);
  return {
    stop: () => {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
