// What the next recording answers, and the words that answer is expected to
// use, to bias the transcription.
import { UPDATE_WORDS } from "@/lib/commands/words";
import type { ReplyRequest } from "@/lib/replies";
import { NUMBER_WORDS } from "@/lib/spoken-numbers";

import type { Item, Ramble, ReplyAction } from "./api";

/** What the next recording answers. */
export type Purpose =
  | { kind: "ramble" }
  | { kind: "update" }
  | { kind: "reply"; action: ReplyAction; item: Item; request: ReplyRequest }
  | {
      kind: "ramble-answer";
      /** Said before the answer: "redo 2:" makes the answer a redo's new words. */
      prefix?: string;
      /** The question this answers; its repo names bias the hearing. */
      question?: string;
      /** Drafting failed: the only answer Ramble takes is "try again". */
      failed?: true;
    };

type RambleAnswer = Extract<Purpose, { kind: "ramble-answer" }>;

const DRAFT_WORDS = [
  "yes",
  "no",
  "file",
  "them",
  "the",
  "drafts",
  "drop",
  "redo",
  "number",
  "cancel",
  "forget",
  ...Object.keys(NUMBER_WORDS),
];

const REPLY_WORDS = ["yes", "no", "send", "change"];

const RETRY_WORDS = ["try", "again"];

/** The name said as a whole word in the question, not inside another: "ram" isn't in "ramble". */
function named(question: string, name: string): boolean {
  const escaped = name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\w-])${escaped}(?![\\w-])`).test(question);
}

/**
 * The words the answer is expected to use. A drafts answer lists only the repos
 * its question named, not every watched one. A redo's new words are free
 * speech, so they get none.
 */
export function expectedWords(
  p: Purpose,
  repoNames: readonly string[],
): string[] {
  switch (p.kind) {
    case "update":
      return [...UPDATE_WORDS];
    case "reply":
      return REPLY_WORDS;
    case "ramble-answer": {
      if (p.prefix) return [];
      if (p.failed) return RETRY_WORDS;
      const question = (p.question ?? "").toLowerCase();
      return [...DRAFT_WORDS, ...repoNames.filter((n) => named(question, n))];
    }
    default:
      return [];
  }
}

/**
 * What an answer to this ramble is: an answer to its read-back, whose repo
 * names bias the hearing, or "try again" when drafting failed. A redo's
 * prefix makes the answer that draft's new words.
 */
export function answerTo(
  ramble: Pick<Ramble, "phase" | "say"> | null,
  prefix?: string,
): RambleAnswer {
  return {
    kind: "ramble-answer",
    ...(prefix === undefined ? {} : { prefix }),
    ...(ramble === null
      ? {}
      : ramble.phase === "failed"
        ? { failed: true as const }
        : { question: ramble.say }),
  };
}

/**
 * What stays open for the next tap after an answer Ramble couldn't use: the
 * same question, so its repo names still bias the hearing, or, after drafting
 * failed, the same "try again". A redo's prefix isn't kept; the next tap
 * answers the question.
 */
export function stillOpen(p: RambleAnswer): RambleAnswer {
  return {
    kind: "ramble-answer",
    ...(p.question === undefined ? {} : { question: p.question }),
    ...(p.failed ? { failed: true as const } : {}),
  };
}
