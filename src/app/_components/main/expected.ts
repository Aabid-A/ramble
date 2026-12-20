// What the next recording answers, and the words that answer is expected to
// use, to bias the transcription.
import { UPDATE_WORDS } from "@/lib/commands/words";
import type { ReplyRequest } from "@/lib/replies";
import { NUMBER_WORDS } from "@/lib/spoken-numbers";

import type { Item, ReplyAction } from "./api";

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
    };

const DRAFT_WORDS = [
  "yes",
  "no",
  "file",
  "them",
  "the",
  "drafts",
  "drop",
  "redo",
  "cancel",
  "forget",
  ...Object.keys(NUMBER_WORDS),
];

const REPLY_WORDS = ["yes", "no", "send", "change"];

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
      const question = (p.question ?? "").toLowerCase();
      return [...DRAFT_WORDS, ...repoNames.filter((n) => named(question, n))];
    }
    default:
      return [];
  }
}

/**
 * What stays open for the next tap after an answer Ramble couldn't use: the
 * same question, so its repo names still bias the hearing. A redo's prefix
 * isn't kept; the next tap answers the question.
 */
export function stillOpen(
  p: Extract<Purpose, { kind: "ramble-answer" }>,
): Purpose {
  return p.question === undefined
    ? { kind: "ramble-answer" }
    : { kind: "ramble-answer", question: p.question };
}
