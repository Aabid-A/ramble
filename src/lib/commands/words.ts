// The fixed words of the spoken commands. Kept apart from the parser, which
// reads the store, so the page can bias a transcription towards them.
import { NUMBER_WORDS } from "@/lib/spoken-numbers";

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
export const APPROVE = "approve";
export const OPTION = "option";

/** Asks for more about an item: "tell me more", "tell me more about number 3". */
export const TELL_MORE = "tell me more";

/** The words that name an item by its number: "number 3", "item 3". */
export const TARGET_WORDS = ["number", "item"] as const;

/** The words that join a verb to its target: "reply to number 2", "option B on it". */
export const JOIN_WORDS = ["to", "on", "for", "about"] as const;

/**
 * The words of an answer to the update: the commands, the verbs and the words
 * that name an item and its number. One-word entries, so each can bias the
 * hearing on its own.
 */
export const UPDATE_WORDS: readonly string[] = [
  ...new Set([
    ...Object.keys(BARE).flatMap((k) => k.split(" ")),
    ...ANSWER_VERBS,
    APPROVE,
    OPTION,
    ...TELL_MORE.split(" "),
    ...TARGET_WORDS,
    ...JOIN_WORDS,
    ...Object.keys(NUMBER_WORDS),
  ]),
];
