// The fixed words of the spoken commands. Kept apart from the parser, which
// reads the store, so the page can bias a transcription towards them.
import { NUMBER_WORDS } from "../spoken-numbers";

import type { BareKind } from "./types";

/** Commands said as the whole answer: "next", "that's enough". */
export const BARE: Record<string, BareKind> = {
  next: "next",
  "next item": "next",
  repeat: "repeat",
  "repeat that": "repeat",
  "say that again": "repeat",
  stop: "stop",
  "that's enough": "enough",
  "that is enough": "enough",
  yes: "yes",
  yeah: "yes",
  yep: "yes",
  "yes please": "yes",
  no: "no",
  nope: "no",
  cancel: "cancel",
  "file them": "file-all",
  "forget that": "forget",
  "history off": "history-off",
  "history on": "history-on",
  "try again": "try-again",
  "focus off": "focus-off",
};

/** The verbs that lead an answer with words after it: "reply: …". */
export const ANSWER_VERBS = ["reply", "revise", "unblock"] as const;

/** The verbs that take a target: "approve number 3", "option 2 on number 3". */
export const TARGET_VERBS = ["approve", "option"] as const;

/**
 * The words an answer to the update starts with: the one-word commands and the
 * verbs that take a target.
 */
export const UPDATE_WORDS: readonly string[] = [
  ...Object.keys(BARE).filter((k) => !k.includes(" ")),
  ...ANSWER_VERBS,
  ...TARGET_VERBS,
  ...Object.keys(NUMBER_WORDS),
];
