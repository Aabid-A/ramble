// Cleaning: the first code stage after transcription. Applies the owner's
// corrections, then drops stutters, fillers and repeated words, reporting each
// change as an event. See docs/learn/cleaning.md.
import { readNumber } from "@/lib/spoken-numbers";

import { runStage, type Clock, type StageResult } from "./stage";
import { capitalise, compact, stopWords, wordsOf } from "./text";

/** The part of the vocabulary cleaning reads: heard → meant. */
export type Corrections = Record<string, string>;

type Removal = "filler" | "stutter" | "repeat";

export type CleaningEvent =
  | { type: "removed"; kind: Removal; text: string; word: number }
  | { type: "corrected"; heard: string; meant: string; word: number };

type Token = {
  /** Position in the transcription's words, so the stage panel can point at it. */
  word: number;
  lead: string;
  core: string;
  trail: string;
};

const fillerWords = new Set([
  "uh",
  "uhh",
  "um",
  "umm",
  "er",
  "erm",
  "ah",
  "hmm",
  "mm",
  "mhm",
]);
// "like" after these is the verb or part of a phrase: "I like", "looks like".
const likeKept = new Set(
  (
    "i you we they he she would id youd wed theyd dont doesnt didnt do does did " +
    "looks look looked feels feel felt sounds sound seems seem something anything nothing more much"
  ).split(" "),
);
// "like" after these, or first in a sentence, is a filler: "it's like slow".
const likeFillerAfter = new Set(
  (
    "and but so or then just really it its is are was were be should could can will to um uh " +
    "thats theres"
  ).split(" "),
);
// "like the old one", "like how radar does it": a comparison, kept.
const comparisonNext = new Set(
  "a an the this that these those my your our his her their how what when".split(
    " ",
  ),
);
// "you know" after these is a question or a clause: "do you know if".
const youKnowKept = new Set("do did dont didnt if whether as".split(" "));
// Repeats that are often grammatical: "I said that that was wrong".
const repeatsAllowed = new Set(["that", "had"]);

const sentenceEnd = /[.?!]/;

function keyOf(token: Token): string {
  return wordsOf(token.core).join(" ");
}

function tokenize(transcription: string): Token[] {
  return transcription
    .split(/\s+/)
    .filter(Boolean)
    .map((raw, word) => {
      const match = /^([^A-Za-z0-9]*)(.*?)([^A-Za-z0-9]*)$/.exec(raw);
      return {
        word,
        lead: match?.[1] ?? "",
        core: match?.[2] ?? raw,
        trail: match?.[3] ?? "",
      };
    });
}

/**
 * Removes tokens, keeping any sentence end they carried on the word before.
 * A comma before a removed pause stays only where a new clause follows:
 * "radar, um, the digest" keeps it, "should, um, show" loses it.
 */
function drop(tokens: Token[], doomed: Set<Token>): Token[] {
  const kept: Token[] = [];
  tokens.forEach((token, i) => {
    if (!doomed.has(token)) {
      kept.push(token);
      return;
    }
    const previous = kept[kept.length - 1];
    if (!previous) return;
    const end = sentenceEnd.exec(token.trail)?.[0];
    const next = tokens.slice(i + 1).find((t) => !doomed.has(t));
    if (end && !sentenceEnd.test(previous.trail)) {
      kept[kept.length - 1] = { ...previous, trail: end };
    } else if (
      previous.trail.endsWith(",") &&
      (stopWords.has(keyOf(previous)) || !next || !stopWords.has(keyOf(next)))
    ) {
      kept[kept.length - 1] = {
        ...previous,
        trail: previous.trail.slice(0, -1),
      };
    }
  });
  return kept;
}

function startsSentence(tokens: Token[], i: number): boolean {
  return i === 0 || sentenceEnd.test(tokens[i - 1].trail);
}

function applyCorrections(
  tokens: Token[],
  corrections: Corrections,
  events: CleaningEvent[],
): Token[] {
  const rules = Object.entries(corrections)
    .map(([heard, meant]) => ({ heard: wordsOf(heard), meant }))
    .filter((rule) => rule.heard.length > 0)
    .sort((a, b) => b.heard.length - a.heard.length);
  const out: Token[] = [];
  let i = 0;
  while (i < tokens.length) {
    const rule = rules.find((r) =>
      r.heard.every(
        (word, k) => tokens[i + k] && keyOf(tokens[i + k]) === word,
      ),
    );
    if (!rule) {
      out.push(tokens[i]);
      i++;
      continue;
    }
    const first = tokens[i];
    const last = tokens[i + rule.heard.length - 1];
    events.push({
      type: "corrected",
      heard: tokens
        .slice(i, i + rule.heard.length)
        .map((t) => t.core)
        .join(" "),
      meant: rule.meant,
      word: first.word,
    });
    out.push({ ...first, core: rule.meant, trail: last.trail });
    i += rule.heard.length;
  }
  return out;
}

function removeStutters(tokens: Token[], events: CleaningEvent[]): Token[] {
  const doomed = new Set<Token>();
  const out = tokens.map((token, i) => {
    // "a-airmouse": the stutter is inside one word.
    const inside = /^([A-Za-z]{1,3})-([A-Za-z].*)$/.exec(token.core);
    if (inside && inside[2].toLowerCase().startsWith(inside[1].toLowerCase())) {
      events.push({
        type: "removed",
        kind: "stutter",
        text: `${inside[1]}-`,
        word: token.word,
      });
      return { ...token, core: inside[2] };
    }
    // "th- the": a cut-off start followed by the whole word.
    const next = tokens[i + 1];
    if (
      token.trail.startsWith("-") &&
      next &&
      keyOf(next).startsWith(keyOf(token)) &&
      keyOf(next) !== keyOf(token)
    ) {
      doomed.add(token);
      events.push({
        type: "removed",
        kind: "stutter",
        text: token.core + token.trail,
        word: token.word,
      });
    }
    return token;
  });
  return out.filter((token) => !doomed.has(token));
}

function isFillerLike(tokens: Token[], i: number): boolean {
  const token = tokens[i];
  if (keyOf(token) !== "like") return false;
  const previous = tokens[i - 1];
  const next = tokens[i + 1];
  if (!next || sentenceEnd.test(token.trail)) return false;
  // In this order: the verb right after "I", "would" ("I'd like, um, a dark
  // mode") stays even with a comma after it.
  if (
    previous &&
    !previous.trail.endsWith(",") &&
    likeKept.has(compact(previous.core))
  ) {
    return false;
  }
  // A comma after it marks the filler: "it takes, like, ten seconds".
  if (token.trail.includes(",")) return true;
  // "drops, like ten seconds" means about ten seconds: kept.
  if (readNumber([keyOf(next)], 0) !== null) return false;
  if (previous?.trail.endsWith(",")) return true;
  if (comparisonNext.has(keyOf(next))) return false;
  return (
    startsSentence(tokens, i) || likeFillerAfter.has(compact(previous.core))
  );
}

function removeFillers(tokens: Token[], events: CleaningEvent[]): Token[] {
  const doomed = new Set<Token>();
  const remove = (token: Token, text: string) => {
    doomed.add(token);
    events.push({ type: "removed", kind: "filler", text, word: token.word });
  };
  tokens.forEach((token, i) => {
    const key = keyOf(token);
    const next = tokens[i + 1];
    const previous = tokens[i - 1];
    if (fillerWords.has(key)) remove(token, token.core);
    else if (isFillerLike(tokens, i)) remove(token, token.core);
    else if (
      key === "you" &&
      next &&
      keyOf(next) === "know" &&
      !sentenceEnd.test(token.trail) &&
      !(previous && youKnowKept.has(compact(previous.core)))
    ) {
      doomed.add(next);
      remove(token, `${token.core} ${next.core}`);
    }
  });
  return drop(tokens, doomed);
}

/** "the the radar", "the radar the radar": a repeated word or pair goes. */
function removeRepeats(tokens: Token[], events: CleaningEvent[]): Token[] {
  const doomed = new Set<Token>();
  const sameRun = (a: number, b: number, length: number) => {
    for (let k = 0; k < length; k++) {
      if (keyOf(tokens[a + k]) !== keyOf(tokens[b + k])) return false;
      if (sentenceEnd.test(tokens[a + k].trail)) return false;
    }
    return true;
  };
  let i = 0;
  while (i < tokens.length) {
    let removed = false;
    for (const length of [2, 1]) {
      const j = i + length;
      if (j + length > tokens.length || !sameRun(i, j, length)) continue;
      if (length === 1 && repeatsAllowed.has(keyOf(tokens[i]))) continue;
      const repeat = tokens.slice(i, j);
      repeat.forEach((token) => doomed.add(token));
      events.push({
        type: "removed",
        kind: "repeat",
        text: repeat.map((t) => t.core).join(" "),
        word: repeat[0].word,
      });
      i = j;
      removed = true;
      break;
    }
    if (!removed) i++;
  }
  return drop(tokens, doomed);
}

function render(tokens: Token[]): string {
  return tokens
    .map((token, i) => {
      const core = startsSentence(tokens, i)
        ? capitalise(token.core)
        : token.core;
      return token.lead + core + token.trail;
    })
    .join(" ");
}

export function clean(
  transcription: string,
  corrections: Corrections,
  clock?: Clock,
): StageResult<string, CleaningEvent> {
  return runStage("cleaning", clock, () => {
    const events: CleaningEvent[] = [];
    let tokens = tokenize(transcription);
    tokens = applyCorrections(tokens, corrections, events);
    tokens = removeStutters(tokens, events);
    tokens = removeFillers(tokens, events);
    tokens = removeRepeats(tokens, events);
    return { output: render(tokens), events };
  });
}
