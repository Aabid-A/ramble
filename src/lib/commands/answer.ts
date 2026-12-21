// Judges a spoken answer to "File them?" or "Send?". The server and the page
// share it, so it imports nothing. Only for when Ramble waits for a yes or no:
// anywhere else these phrases are part of a ramble.

/**
 * "yes" and "no" are the whole answer. "mixed" has a yes in it and something
 * more: a condition, a change, a doubt. Only "yes" may write to GitHub.
 */
export type Verdict = "yes" | "no" | "mixed" | "unclear";

export const NOTHING_FILED =
  "Nothing filed yet. Say yes to file, or redo and what to change.";
export const NOTHING_SENT =
  "Nothing sent yet. Say yes to send, or redo and what to change.";

const THING = "(?:this|that|it|them)";

const YES = [
  "yes",
  "yeah",
  "yep",
  "yup",
  "yh",
  "sure",
  "okay",
  "ok",
  "alright",
  "all right",
  `go ahead(?: and (?:file|send) ${THING})?`,
  "do it",
  "please do",
  "(?:that )?(?:sounds|looks) good",
  "that's fine",
  "that is fine",
  `(?:file|send) ${THING}`,
  "file the drafts",
  `you can (?:add|file|send) ${THING}`,
].join("|");

const NO = [
  "no",
  "nope",
  "nah",
  "not now",
  "leave (?:it|them)",
  `(?:don't|do not) (?:add|file|send) ${THING}`,
  "cancel",
].join("|");

/** Said along with a yes or a no; on its own it is neither. */
const COURTESY = "please|thanks|thank you";

// Every phrase ends at a space, so `said` gets one added.
const only = (phrases: string) =>
  new RegExp(`^(?:(?:${phrases}|${COURTESY}) )+$`);
const has = (phrases: string) => new RegExp(`(?:^| )(?:${phrases}) `);

const ONLY_YES = only(YES);
const ONLY_NO = only(NO);
const SOME_YES = has(YES);
const SOME_NO = has(NO);
/** "yeah no, leave it" is a no. */
const LEADING_YEAH = /^(?:yes|yeah) /;

export function judgeAnswer(text: string): Verdict {
  // Letters and digits of any script stay, so no unread word is left out.
  const said = `${text
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/[^\p{L}\p{M}\p{N}']+/gu, " ")
    .trim()} `;
  const rest = said.replace(LEADING_YEAH, "");
  if (ONLY_NO.test(rest) && SOME_NO.test(rest)) return "no";
  if (ONLY_YES.test(said) && SOME_YES.test(said)) return "yes";
  return SOME_YES.test(said) ? "mixed" : "unclear";
}
