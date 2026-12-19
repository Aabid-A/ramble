// Filing: the only code that writes a draft to GitHub. `fileDrafts` takes a
// `ConfirmedReadBack`, which only `confirmReadBack` makes, and that needs the
// read-back the owner heard. So no code path writes without a yes.
import type { Draft } from "@/lib/drafting";
import { GhError, runGh, type Gh } from "@/lib/repos/gh";

import { commentArgs, createArgs, draftBody } from "./body";

export { directionLine, draftBody } from "./body";

/** A draft ready to file: its repo is settled. */
export type FilingDraft = {
  /** The draft's number in the review panel, from 1. */
  n: number;
  draft: Draft & { repo: string };
  /** The cleaned words of the segments it came from. */
  cleaned: string;
  /** The repo has a `factory.json`. */
  factory: boolean;
};

export type ReadBack = {
  /** What Ramble says: "3 drafts: 2 for airmouse, 1 for radar. File them?" */
  say: string;
  drafts: FilingDraft[];
};

declare const confirmed: unique symbol;
/** A read-back the owner said yes to, for some or all of its drafts. */
export type ConfirmedReadBack = {
  readonly [confirmed]: true;
  readonly drafts: readonly FilingDraft[];
};

const shortName = (repo: string) => repo.split("/").pop() ?? repo;

export function readBack(drafts: FilingDraft[]): ReadBack {
  const counts = new Map<string, number>();
  for (const { draft } of drafts) {
    const name = shortName(draft.repo);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const per = [...counts].map(([name, k]) => `${k} for ${name}`).join(", ");
  const k = drafts.length;
  return {
    say: `${k} ${k === 1 ? "draft" : "drafts"}: ${per}. File them?`,
    drafts,
  };
}

/**
 * The owner's yes to a read-back: all its drafts, or only those numbered. A
 * number the read-back doesn't hold is left out; null when nothing is left.
 */
export function confirmReadBack(
  heard: ReadBack,
  numbers?: number[],
): ConfirmedReadBack | null {
  const drafts = heard.drafts.filter(
    (one) => numbers === undefined || numbers.includes(one.n),
  );
  return drafts.length === 0
    ? null
    : ({ drafts } as unknown as ConfirmedReadBack);
}

export type Filed =
  | {
      n: number;
      ok: true;
      repo: string;
      number: number;
      url: string;
      comment: boolean;
    }
  | { n: number; ok: false; repo: string; reason: string };

/** `Filed 3: airmouse #31 and #32, radar comment on #12.` or the partial-failure line. */
export function filedSay(results: Filed[]): string {
  const done = results.filter((r) => r.ok);
  const failed = results.filter((r) => !r.ok);
  const label = (r: Filed & { ok: true }) =>
    r.comment
      ? `${shortName(r.repo)} comment on #${r.number}`
      : `${shortName(r.repo)} #${r.number}`;
  if (failed.length === 0)
    return `Filed ${done.length}: ${done.map(label).join(", ")}.`;
  const names = [...new Set(failed.map((r) => shortName(r.repo)))];
  const reasons = failed.map(
    (r) =>
      `${shortName(r.repo)} didn't go through: ${(r as { reason: string }).reason}`,
  );
  return `Filed ${done.length} of ${results.length}. ${[...new Set(reasons)].join(". ")}. Say 'file them' to retry ${names.join(" and ")}.`;
}

/** Writes each confirmed draft, one at a time; a failure keeps going so one repo can't hold the rest back. */
export async function fileDrafts(
  confirmedReadBack: ConfirmedReadBack,
  deps: { gh?: Gh } = {},
): Promise<Filed[]> {
  const gh = deps.gh ?? runGh;
  const results: Filed[] = [];
  for (const { n, draft, cleaned, factory } of confirmedReadBack.drafts) {
    const body = draftBody(draft, cleaned, factory);
    const comment = draft.target.type === "comment";
    try {
      const out = await gh(
        draft.target.type === "comment"
          ? commentArgs(draft.repo, draft.target.issue, body)
          : createArgs(draft.repo, draft.title, body, factory),
      );
      const url = out.trim().split("\n").pop() ?? "";
      const number =
        draft.target.type === "comment"
          ? draft.target.issue
          : Number(/\/(\d+)$/.exec(url)?.[1] ?? 0);
      results.push({ n, ok: true, repo: draft.repo, number, url, comment });
    } catch (error) {
      results.push({
        n,
        ok: false,
        repo: draft.repo,
        reason: error instanceof GhError ? error.message : "GitHub refused it",
      });
    }
  }
  return results;
}
