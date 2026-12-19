import { formatRepoRef, refMatches, type RepoRef } from "../store";
import type { Target } from "./types";

export type TargetResult<T> =
  { ok: true; item: T; index: number } | { ok: false; say: string };

/**
 * Finds the update item a command means. Items are numbered from 1 as the
 * update reads them; `current` is the index of the one playing, or null.
 */
export function resolveTarget<T extends { repo: RepoRef }>(
  target: Target,
  items: T[],
  current: number | null,
): TargetResult<T> {
  const found = (index: number): TargetResult<T> => {
    const item = items[index];
    return item === undefined
      ? { ok: false, say: "I can't find that item." }
      : { ok: true, item, index };
  };

  if (target.kind === "current") {
    return current === null
      ? { ok: false, say: "Nothing is playing. Say a number." }
      : found(current);
  }
  if (target.kind === "number") {
    return target.n >= 1 && target.n <= items.length
      ? found(target.n - 1)
      : { ok: false, say: `There is no number ${target.n}.` };
  }

  const matches = items.flatMap((item, index) =>
    refMatches(target.repo, item.repo) ? [index] : [],
  );
  const name = formatRepoRef(target.repo);
  if (matches.length === 0) {
    return { ok: false, say: `There is no ${name} item.` };
  }
  // Several items for one repo: "that" settles it when the playing one is among them.
  if (matches.length > 1 && current !== null && matches.includes(current)) {
    return found(current);
  }
  const [only] = matches;
  return matches.length === 1 && only !== undefined
    ? found(only)
    : { ok: false, say: `There is more than one ${name} item. Say a number.` };
}
