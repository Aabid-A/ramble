// Splitting: cuts the cleaned text into segments, one idea each. See
// docs/learn/splitting.md.
import {
  clearRepo,
  scoreRepos,
  type Candidate,
  type Nicknames,
} from "./match-repos";
import { runStage, type Clock, type StageResult } from "./stage";

export type SplittingEvent =
  | { type: "sentence"; index: number; text: string; repo: string | null }
  | { type: "cut"; before: number; reason: "cue"; cue: string }
  | { type: "cut"; before: number; reason: "repo"; from: string; to: string }
  | { type: "segment"; index: number; text: string };

/** A score this high means the sentence said something about a repo. */
const minLean = 0.2;
/**
 * A sentence this sure of another repo, and 0.2 ahead, starts a new segment
 * even below the clear-winner 0.6: two seed words ("the clutch and the
 * pointer") move the topic, one ("the pointer") does not.
 */
const minShift = 0.5;

type Piece = { text: string; cue: string | null };

// Connectors that open a new idea and are dropped from the segment's text.
const openers = /^(?:and\s+also|oh\s+and|oh\s+also|also)\b[\s,:]*/i;
// Phrases that open a new idea and stay, since they read as part of it.
const kept = /^(?:and\s+)?(?:another\s+thing|one\s+more\s+thing)\b/i;
// The same cues inside a sentence: "also" only after a comma, so "it should
// also scroll" stays whole.
const inside =
  /(,\s*(?:and\s+also|oh\s+also|also)\b|,?\s+oh\s+and\b|,?\s+(?:and\s+)?another\s+thing\b|,?\s+one\s+more\s+thing\b)/i;

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function sentencesOf(text: string): string[] {
  return (text.match(/[^.?!]+[.?!]*/g) ?? [])
    .map((sentence) => sentence.trim())
    .filter((sentence) => /[A-Za-z0-9]/.test(sentence));
}

/** Splits a sentence at its cues; each piece after a cue is marked with it. */
function piecesOf(sentence: string): Piece[] {
  const pieces: Piece[] = [];
  let rest = sentence;
  let cue: string | null = null;
  for (;;) {
    const opener = openers.exec(rest);
    if (opener && rest.length > opener[0].length) {
      cue = opener[0].replace(/[\s,:]+$/, "").toLowerCase();
      rest = capitalise(rest.slice(opener[0].length));
    } else if (kept.test(rest)) {
      cue = kept.exec(rest)?.[0].toLowerCase() ?? cue;
      rest = capitalise(rest);
    }
    // Look for the next cue past the one this piece opens with.
    const skip = kept.exec(rest)?.[0].length ?? 0;
    const found = inside.exec(rest.slice(skip));
    const next = found && { index: found.index + skip };
    if (!next || next.index === 0) {
      pieces.push({ text: rest, cue });
      return pieces;
    }
    const before = rest.slice(0, next.index).replace(/[\s,]+$/, "");
    pieces.push({ text: before.endsWith(".") ? before : `${before}.`, cue });
    rest = rest.slice(next.index).replace(/^[\s,]+/, "");
    cue = null;
  }
}

export function split(
  cleaned: string,
  candidates: Candidate[],
  nicknames: Nicknames,
  clock?: Clock,
): StageResult<string[], SplittingEvent> {
  return runStage("splitting", clock, () => {
    const events: SplittingEvent[] = [];
    // A segment's repo: its clear winner, or else the repo it leans to, so a
    // close first idea ("herdr, …") still ends where another repo is named.
    const segments: {
      pieces: string[];
      repo: string | null;
      lean: string | null;
    }[] = [];
    const pieces = sentencesOf(cleaned)
      .flatMap(piecesOf)
      .filter((piece) => /[A-Za-z0-9]/.test(piece.text));
    pieces.forEach((piece, index) => {
      const scores = scoreRepos(piece.text, candidates, nicknames);
      const repo = clearRepo(scores, minShift);
      const lean =
        scores[0] && scores[0].score >= minLean ? scores[0].repo : null;
      events.push({ type: "sentence", index, text: piece.text, repo });
      const current = segments[segments.length - 1];
      const currentRepo = current ? (current.repo ?? current.lean) : null;
      if (current && piece.cue) {
        events.push({
          type: "cut",
          before: index,
          reason: "cue",
          cue: piece.cue,
        });
      } else if (current && repo && currentRepo && repo !== currentRepo) {
        events.push({
          type: "cut",
          before: index,
          reason: "repo",
          from: currentRepo,
          to: repo,
        });
      } else if (current) {
        current.pieces.push(piece.text);
        current.repo ??= repo;
        current.lean ??= lean;
        return;
      }
      segments.push({ pieces: [piece.text], repo, lean });
    });
    const output = segments.map((segment) => segment.pieces.join(" "));
    output.forEach((text, index) =>
      events.push({ type: "segment", index, text }),
    );
    return { output, events };
  });
}
