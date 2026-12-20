// Plays the hologram's beats on timers as the ramble's stages stream in. The page
// never waits on it: push() only queues, and the queue drains on its own.
import type { RambleEvent } from "@/lib/rambles";

import {
  beatsFor,
  emptyHolo,
  HOLD_MS,
  pace,
  type Beat,
  type Holo,
} from "./hologram-beats";

export type Player = {
  /** Queues the beats for one streamed event; the first plays at once if nothing is playing. */
  push(event: RambleEvent): void;
  /** Drops whatever is queued or on show. */
  reset(): void;
};

export function createPlayer(show: (holo: Holo | null) => void): Player {
  let queue: Beat[] = [];
  let done = false;
  let shown = emptyHolo;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const apply = (beat: Beat) => {
    shown = beat(shown);
    show(shown);
  };
  const skipAhead = () => {
    const { skip } = pace(queue.length, done);
    for (let i = 0; i < skip; i++) apply(queue.shift()!);
  };
  function next() {
    timer = null;
    skipAhead();
    const beat = queue.shift();
    if (!beat) return;
    apply(beat);
    if (shown.settling) {
      // the last beat holds while the words fade, then the ring closes again
      timer = setTimeout(() => {
        timer = null;
        shown = emptyHolo;
        show(null);
      }, HOLD_MS);
      return;
    }
    // each beat stays up a while, shorter when more are waiting
    timer = setTimeout(next, pace(Math.max(1, queue.length), done).wait);
  }
  function reset() {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    queue = [];
    done = false;
    shown = emptyHolo;
    show(null);
  }

  return {
    push(event) {
      if (event.type === "error") return reset();
      if (event.type === "say") done = true;
      queue.push(...beatsFor(event));
      if (timer === null) next();
      else if (done) {
        // drafting has returned: jump to the last beats and play them quickly
        skipAhead();
        clearTimeout(timer);
        timer = setTimeout(next, pace(Math.max(1, queue.length), true).wait);
      }
    },
    reset,
  };
}
