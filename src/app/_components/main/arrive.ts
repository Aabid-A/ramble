// How content arriving on the main screen is ordered and keyed. main.css's
// .ms-arrive does the moving; this decides which siblings wait for which, and
// when React mounts a node afresh (so it arrives again) or keeps it.
import type { Ramble } from "./api";

type Draft = Ramble["drafts"][number]["draft"];

/**
 * Siblings arriving together are staggered; from the sixth on they arrive at
 * once. main.css has one `.ms-arrive[data-order="n"]` rule for each slot from
 * 1 to this number: change both together.
 */
export const MAX_STAGGER = 6;

/** The stagger slot of the n-th sibling to arrive, as main.css's .ms-arrive reads it. */
export const staggerSlot = (n: number) => Math.min(n, MAX_STAGGER);

/**
 * A key per draft from what it says: repo, target and title. A redone draft
 * gets a new key and arrives again. When a draft is dropped, the others keep
 * their keys and so their place without arriving again. Twins are told apart
 * by count, so dropping the first of two twins renames the second.
 */
export function draftKeys(
  drafts: { draft: Pick<Draft, "repo" | "target" | "title"> }[],
): string[] {
  const seen = new Map<string, number>();
  return drafts.map((d) => {
    const target = d.draft.target.type === "new" ? "new" : d.draft.target.issue;
    const base = `${d.draft.repo ?? ""}|${target}|${d.draft.title}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return n === 0 ? base : `${base}#${n}`;
  });
}
