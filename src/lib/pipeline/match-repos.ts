// Repo matching: scores every candidate repo for each segment from what the
// segment says, with no model. See docs/learn/repo-matching.md.
import type { WatchedRepo } from "@/lib/repos";
import { nameParts } from "@/lib/repos/parse";

import { runStage, type Clock, type StageResult } from "./stage";
import {
  compact,
  genericSeeds,
  round,
  similarity,
  soundCode,
  stem,
  stopWords,
  wordsOf,
} from "./text";

/** A repo the segment could belong to: a watched repo, as the repo catalog gives it. */
export type Candidate = Pick<
  WatchedRepo,
  "fullName" | "name" | "seedWords" | "focused"
> &
  Partial<Pick<WatchedRepo, "pushedAt">>;

/** nickname → repo name, from the vocabulary. */
export type Nicknames = Record<string, string>;

type EvidenceKind = "name" | "nickname" | "fuzzy" | "sound" | "seed";

export type Evidence = {
  kind: EvidenceKind;
  /** The words in the segment. */
  heard: string;
  /** What they matched: a name, nickname or seed word. */
  matched: string;
  weight: number;
};

export type RepoScore = {
  repo: string;
  /** 0 to 1: the evidence weights combined, so each extra hit adds less. */
  score: number;
  evidence: Evidence[];
};

export type RepoMatch = {
  segment: number;
  /** The three best candidates, best first. */
  top: RepoScore[];
  /** The clear winner, or null when the segment is close. */
  repo: string | null;
  status: "clear" | "close";
};

export type RepoMatchingEvent =
  | { type: "evidence"; segment: number; repo: string; evidence: Evidence }
  | { type: "scored"; segment: number; top: { repo: string; score: number }[] }
  | { type: "picked"; segment: number; repo: string }
  | { type: "close"; segment: number; repos: string[] };

/** The spec's "clear winner": top score at least 0.6 and 0.2 ahead of the next. */
const clearWinner = { minScore: 0.6, minLead: 0.2 };

const weights = {
  name: 0.95,
  /** A name part, such as "portfolio" in portfolio-website, before sharing. */
  part: 0.65,
  /** A README title word or glossary term, before sharing. */
  seed: 0.35,
  /** Times the form's weight and the spelling similarity. */
  fuzzy: 0.85,
  minSimilarity: 0.8,
  /** Times the form's weight. */
  sound: 0.75,
};
const longestWindow = 5;

type Form = {
  kind: "name" | "nickname" | "part";
  text: string;
  key: string;
  weight: number;
};

type Window = { heard: string; key: string; size: number };

function windowsOf(words: string[]): Window[] {
  const windows: Window[] = [];
  for (let i = 0; i < words.length; i++) {
    for (let n = 1; n <= longestWindow && i + n <= words.length; n++) {
      const slice = words.slice(i, i + n);
      if (slice.every((word) => stopWords.has(word))) continue;
      windows.push({ heard: slice.join(" "), key: slice.join(""), size: n });
    }
  }
  return windows;
}

function containsPhrase(stems: string[], phrase: string[]): boolean {
  return stems.some((_, i) => phrase.every((word, k) => stems[i + k] === word));
}

/** Seed words worth counting, lower-case, each once. */
function usefulSeeds(candidate: Candidate): string[] {
  const seeds = candidate.seedWords
    .map((seed) => seed.toLowerCase().trim())
    .filter(
      (seed) =>
        seed.length > 1 && !genericSeeds.has(seed) && !stopWords.has(seed),
    );
  return [...new Set(seeds)];
}

/** How many candidates share each seed word: a seed every repo has says little. */
function seedSharing(candidates: Candidate[]): Map<string, number> {
  const sharing = new Map<string, number>();
  for (const candidate of candidates) {
    const seeds = new Set([...usefulSeeds(candidate), ...partsOf(candidate)]);
    for (const seed of seeds) sharing.set(seed, (sharing.get(seed) ?? 0) + 1);
  }
  return sharing;
}

function partsOf(candidate: Candidate): string[] {
  return nameParts(candidate.name).filter(
    (part) => !genericSeeds.has(part) && !stopWords.has(part),
  );
}

function formsOf(
  candidate: Candidate,
  nicknames: Nicknames,
  sharing: Map<string, number>,
): Form[] {
  const forms: Form[] = [
    {
      kind: "name",
      text: candidate.name,
      key: compact(candidate.name),
      weight: weights.name,
    },
  ];
  for (const [nickname, repo] of Object.entries(nicknames)) {
    if (repo.toLowerCase() !== candidate.name.toLowerCase()) continue;
    forms.push({
      kind: "nickname",
      text: nickname,
      key: compact(nickname),
      weight: weights.name,
    });
  }
  // A name of one word ("radar") is already a form; "herdr-config" adds "herdr".
  if (nameParts(candidate.name).length > 1) {
    for (const part of partsOf(candidate)) {
      forms.push({
        kind: "part",
        text: part,
        key: part,
        weight: weights.part / (sharing.get(part) ?? 1),
      });
    }
  }
  return forms.filter((form) => form.key.length > 0);
}

/** The best hit of one form in the segment: exact, then spelling, then sound. */
function formEvidence(form: Form, windows: Window[]): Evidence | null {
  const exact = windows.find((w) => w.key === form.key);
  if (exact) {
    return {
      kind: form.kind === "part" ? "seed" : form.kind,
      heard: exact.heard,
      matched: form.text,
      weight: form.weight,
    };
  }
  let best: Evidence | null = null;
  // A near miss may split the form in two ("air mouse"), but no more, so
  // random runs of short words don't spell a repo.
  const longest = wordsOf(form.text).length + 1;
  const code = soundCode(form.key);
  for (const window of windows) {
    if (window.key.length < 4 || window.size > longest) continue;
    const alike = similarity(window.key, form.key);
    if (
      window.key[0] === form.key[0] &&
      window.key.length >= 5 &&
      alike >= weights.minSimilarity
    ) {
      const weight = form.weight * weights.fuzzy * alike;
      if (!best || weight > best.weight) {
        best = {
          kind: "fuzzy",
          heard: window.heard,
          matched: form.text,
          weight,
        };
      }
    }
    const minCode = window.size > 1 ? 4 : 3;
    if (code.length >= minCode && soundCode(window.key) === code) {
      const weight = form.weight * weights.sound;
      if (!best || weight > best.weight) {
        best = {
          kind: "sound",
          heard: window.heard,
          matched: form.text,
          weight,
        };
      }
    }
  }
  return best;
}

function seedEvidence(
  candidate: Candidate,
  stems: string[],
  sharing: Map<string, number>,
): Evidence[] {
  const parts = new Set(partsOf(candidate));
  return usefulSeeds(candidate).flatMap((seed) => {
    if (parts.has(seed)) return []; // name parts are weighed as forms
    if (!containsPhrase(stems, wordsOf(seed).map(stem))) return [];
    return [
      {
        kind: "seed" as const,
        heard: seed,
        matched: seed,
        weight: weights.seed / (sharing.get(seed) ?? 1),
      },
    ];
  });
}

/** Ties (most often two repos with no evidence) go to the focused, then the most recently pushed. */
function tieOrder(a: Candidate, b: Candidate): number {
  if (a.focused !== b.focused) return a.focused ? -1 : 1;
  const pushed = (c: Candidate) => Date.parse(c.pushedAt ?? "") || 0;
  return pushed(b) - pushed(a) || a.fullName.localeCompare(b.fullName);
}

/** Every candidate's score for one text, best first. */
export function scoreRepos(
  text: string,
  candidates: Candidate[],
  nicknames: Nicknames,
): RepoScore[] {
  const words = wordsOf(text);
  const windows = windowsOf(words);
  const stems = words.map(stem);
  const sharing = seedSharing(candidates);
  const focusOn = candidates.some((candidate) => candidate.focused);
  const rank = new Map(
    [...candidates]
      .sort(tieOrder)
      .map((candidate, i) => [candidate.fullName, i]),
  );
  return candidates
    .map((candidate) => {
      let evidence = [
        ...formsOf(candidate, nicknames, sharing).flatMap(
          (form) => formEvidence(form, windows) ?? [],
        ),
        ...seedEvidence(candidate, stems, sharing),
      ];
      // Focus narrows matching; a repo outside it still counts when named.
      if (focusOn && !candidate.focused) {
        evidence = evidence.filter((e) => e.kind !== "seed");
      }
      // Rounded first, so the score is what the shown weights add up to.
      const shown = evidence.map((e) => ({ ...e, weight: round(e.weight) }));
      const miss = shown.reduce((left, e) => left * (1 - e.weight), 1);
      return {
        repo: candidate.fullName,
        score: round(1 - miss),
        evidence: shown,
      };
    })
    .sort(
      (a, b) =>
        b.score - a.score || (rank.get(a.repo) ?? 0) - (rank.get(b.repo) ?? 0),
    );
}

/**
 * With no evidence for any repo and exactly one focused repo, the segment
 * belongs to that repo: the owner's focus is the answer, so nothing is asked.
 */
function focusFallback(
  scores: RepoScore[],
  candidates: Candidate[],
): string | null {
  if (scores.some((score) => score.score > 0)) return null;
  const focused = candidates.filter((candidate) => candidate.focused);
  return focused.length === 1 ? focused[0].fullName : null;
}

/**
 * The clear winner among scores sorted best first, or null. Splitting passes
 * a lower `minScore` to see where the topic moves; the lead stays 0.2.
 */
export function clearRepo(
  scores: RepoScore[],
  minScore = clearWinner.minScore,
): string | null {
  const [top, next] = scores;
  if (!top || top.score < minScore) return null;
  if (next && round(top.score - next.score) < clearWinner.minLead) return null;
  return top.repo;
}

export function matchRepos(
  segments: string[],
  candidates: Candidate[],
  nicknames: Nicknames,
  clock?: Clock,
): StageResult<RepoMatch[], RepoMatchingEvent> {
  return runStage("repo-matching", clock, () => {
    const events: RepoMatchingEvent[] = [];
    const output = segments.map((text, segment): RepoMatch => {
      const scores = scoreRepos(text, candidates, nicknames);
      const top = scores.slice(0, 3);
      for (const score of top) {
        for (const evidence of score.evidence) {
          events.push({
            type: "evidence",
            segment,
            repo: score.repo,
            evidence,
          });
        }
      }
      events.push({
        type: "scored",
        segment,
        top: top.map(({ repo, score }) => ({ repo, score })),
      });
      const repo = clearRepo(scores) ?? focusFallback(scores, candidates);
      if (repo) events.push({ type: "picked", segment, repo });
      else {
        events.push({
          type: "close",
          segment,
          repos: top.filter((s) => s.score > 0).map((s) => s.repo),
        });
      }
      return { segment, top, repo, status: repo ? "clear" : "close" };
    });
    return { output, events };
  });
}
