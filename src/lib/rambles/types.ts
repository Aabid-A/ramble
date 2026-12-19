import type { Draft, DraftSegment, RepoInfo } from "@/lib/drafting";

export type DraftState = {
  draft: Draft;
  status: "pending" | "filed";
  factory: boolean;
  /** Why the last try to file it failed. */
  error: string | null;
  /** Where it was filed. */
  url: string | null;
  /** `airmouse #31` once filed. */
  label: string | null;
};

/** A ramble kept until its drafts are filed or dropped; saved so a reload keeps it. */
export type Ramble = {
  audioId: string;
  /** The id of this ramble in the history; absent when history is off. */
  historyId?: string;
  cleaned: string;
  segments: DraftSegment[];
  repos: RepoInfo[];
  drafts: DraftState[];
  /** failed: drafting didn't work; asking: an unsure draft waits for an answer; readback: waiting for a yes. */
  phase: "failed" | "asking" | "readback";
  /** What Ramble last said. */
  say: string;
};
