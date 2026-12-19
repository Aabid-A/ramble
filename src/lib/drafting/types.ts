// The drafting interface. The rest of Ramble talks to `Drafter`, never to a
// model, so a local model can replace Haiku later without touching callers
// (ADR 0002).

/** One cleaned segment, with what the code stages worked out about it. */
export type DraftSegment = {
  /** The segment's index in the ramble; drafts name the segments they merge by this. */
  id: number;
  text: string;
  /** The clear repo winner (`owner/name`), or null when the segment is close. */
  repo: string | null;
  /** The top three close repos when `repo` is null; empty otherwise. */
  close: string[];
  /** The open issue the segment is about, when issue matching found one. */
  issue: { number: number; title: string } | null;
};

/** A repo the model may name, with its one-line description. */
export type RepoInfo = { fullName: string; description: string };

export type Draft = {
  /** `owner/name`, or null when the model could not pick (then `unsure` lists the options). */
  repo: string | null;
  /** A new issue, or a comment on this issue. */
  target: { type: "new" } | { type: "comment"; issue: number };
  title: string;
  problem: string;
  wanted: string;
  /** Empty when nothing was said. */
  limits: string;
  /** Segments merged into this draft. */
  segmentIds: number[];
  /** Candidate repos to ask the owner about; empty when the repo is settled. */
  unsure: string[];
};

export type Tokens = { input: number; output: number };

export type DraftSuccess = { ok: true; drafts: Draft[]; tokens: Tokens };

export type DraftingErrorCode = "no-key" | "failed";

/** The segments come back so the caller keeps them for "try again". */
export type DraftFailure = {
  ok: false;
  code: DraftingErrorCode;
  /** The sentence the owner reads or hears. */
  message: string;
  segments: DraftSegment[];
};

export type DraftResult = DraftSuccess | DraftFailure;

/** An update item the owner asked to hear more about. */
export type ItemDetail = {
  title: string;
  description: string;
  diffSummary: string;
};

export type ExplainResult =
  | { ok: true; text: string; tokens: Tokens }
  | { ok: false; code: DraftingErrorCode; message: string };

export interface Drafter {
  /** One call for the whole ramble: up to 5 drafts. */
  draft(segments: DraftSegment[], repos: RepoInfo[]): Promise<DraftResult>;
  /** "Redo N: …": drafts again from the same segments with the owner's words. */
  redo(
    segments: DraftSegment[],
    repos: RepoInfo[],
    previous: Draft,
    words: string,
  ): Promise<DraftResult>;
  /** "Tell me more" on one update item. */
  explain(item: ItemDetail): Promise<ExplainResult>;
}

export const maxDrafts = 5;

export const messages: Record<DraftingErrorCode, string> = {
  "no-key":
    "No Anthropic key. Add it to `~/.ramble/anthropic-key`, then say 'try again'. Your ramble is kept.",
  failed:
    "Drafting failed. Your ramble and its segments are kept. Say 'try again'.",
};
