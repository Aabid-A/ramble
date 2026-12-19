import type { Tokens } from "@/lib/drafting";

/** What became of one draft. */
export type DraftRecord = {
  title: string;
  /** The repo the model picked, or null when it asked the owner. */
  pickedRepo: string | null;
  /** The repo the draft was filed to, or would be. */
  repo: string | null;
  /** The owner chose or changed the repo. */
  repoChanged: boolean;
  /** How many times the owner said "redo" for it. */
  redos: number;
  /** Segments merged into the draft. */
  segments: number;
  status: "pending" | "filed" | "dropped";
};

export type StageRecord = { stage: string; output: unknown; ms: number };

/** One line of `~/.ramble/history/rambles.jsonl`. */
export type RambleRecord = {
  id: string;
  /** ISO time the ramble was recorded. */
  at: string;
  /** File name of the 16 kHz mono Opus audio beside the log; null when it could not be kept. */
  audio: string | null;
  transcription: { text: string; ms: number };
  stages: StageRecord[];
  drafting: { ms: number; tokens: Tokens } | null;
  drafts: DraftRecord[];
  /** Words the owner corrected after this ramble. */
  corrections: number;
  /** Page open to the first update line, in ms, when measured with this ramble. */
  catchUpMs: number | null;
};

export type NewRecord = Omit<RambleRecord, "audio" | "corrections">;
