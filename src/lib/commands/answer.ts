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
  "go for it",
  `go ahead(?: and (?:file|send) ${THING})?`,
  "do it",
  "please do",
  "(?:that )?(?:sounds|looks) good",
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

/** "that's fine" alone can be a polite no, so it only counts after a yes. */
const FINE = "that's fine|that is fine";

/** Whisper writes these often; they say nothing. */
const FILLERS = /(?<= )(?:uh|um|er|erm|hmm) /g;

/** Said along with a yes or a no; on its own it is neither. */
const COURTESY = "please|thanks|thank you";

// Every phrase ends at a space, so `said` gets one added.
const only = (phrases: string) =>
  new RegExp(`^(?:(?:${phrases}|${COURTESY}) )+$`);
const has = (phrases: string) => new RegExp(`(?:^| )(?:${phrases}) `);

const ONLY_YES = only(`${YES}|${FINE}`);
const ONLY_NO = only(NO);
const SOME_YES = has(YES);
const SOME_NO = has(NO);
const SOME_FINE = has(FINE);
/** "yeah no, leave it" is a no. */
const LEADING_YEAH = /^(?:yes|yeah) /;

/**
 * A questioning "yes?" is a doubt, not an answer. A "?" anywhere counts, since
 * whisper may add "!", "…" or a filler after it.
 */
export const isQuestion = (text: string) => /[?？]/.test(text);

export function judgeAnswer(text: string): Verdict {
  // Letters and digits of any script stay, so no unread word is left out.
  // Each word ends at a space, with one in front for the fillers.
  const said = ` ${text
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/[^\p{L}\p{M}\p{N}']+/gu, " ")
    .trim()} `
    .replace(FILLERS, "")
    .slice(1);
  const hasYes = SOME_YES.test(said);
  if (isQuestion(text)) return hasYes ? "mixed" : "unclear";
  const rest = said.replace(LEADING_YEAH, "");
  if (ONLY_NO.test(rest) && SOME_NO.test(rest)) return "no";
  const fineFirst =
    SOME_FINE.test(said) && !SOME_YES.test(said.split(new RegExp(FINE))[0]!);
  if (ONLY_YES.test(said) && hasYes && !fineFirst) return "yes";
  return hasYes ? "mixed" : "unclear";
}
