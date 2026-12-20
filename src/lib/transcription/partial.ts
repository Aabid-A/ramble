// Live text: while the owner speaks, the audio so far is transcribed about once a
// second by a small, fast model, and the newest words show under the voice visual.
// Pure scheduling, no I/O: the browser passes in how one pass is run. Only the
// transcription made when listening stops is used for drafting and commands.

/** The words heard so far; `sure[i]` is true when the pass before heard word i too. */
export type LiveWords = { words: string[]; sure: boolean[] };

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
 * Which of `after`'s words the pass before heard too: the longest run of words
 * both share in order, ignoring case and punctuation. A word the small model
 * rewords between passes ("airmass", then "airmask") is new on its own; the
 * words around it stay heard twice.
 */
function heardTwice(before: readonly string[], after: readonly string[]) {
  const a = before.map(bare);
  const b = after.map(bare);
  // shared[i][j]: how many words a[i..] and b[j..] share in order
  const shared = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0),
  );
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      shared[i]![j] =
        a[i] !== "" && a[i] === b[j]
          ? shared[i + 1]![j + 1]! + 1
          : Math.max(shared[i + 1]![j]!, shared[i]![j + 1]!);
    }
  }
  const twice = after.map(() => false);
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i] !== "" && a[i] === b[j]) {
      twice[j] = true;
      i++;
      j++;
    } else if (shared[i + 1]![j]! >= shared[i]![j + 1]!) i++;
    else j++;
  }
  return twice;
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
      settings.onWords({ words, sure: heardTwice(previous, words) });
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
