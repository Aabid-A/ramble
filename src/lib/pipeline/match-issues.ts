// Issue matching: finds the open issue a segment is about, if any, in the repo
// it was matched to. See docs/learn/issue-matching.md.
import { nameParts } from "@/lib/repos/parse";

import type { RepoMatch } from "./match-repos";
import { runStage, type Clock, type StageResult } from "./stage";
import { stem, stopWords, wordsOf } from "./text";

export type OpenIssue = { number: number; title: string };

/** Open issues per repo, keyed by `owner/name`. */
export type OpenIssues = Record<string, OpenIssue[]>;

export type IssueScore = OpenIssue & {
  /** 0 to 1: the share of the title's words the segment says; 1 for a spoken number. */
  score: number;
  shared: string[];
};

export type IssueMatch = {
  segment: number;
  /** The repo searched: the clear winner, or the top candidate when close. */
  repo: string | null;
  /** The strong match, or null: then the segment becomes a new issue. */
  issue: OpenIssue | null;
  reason: "number" | "title" | null;
  /** The three best titles, best first. */
  top: IssueScore[];
};

export type IssueMatchingEvent =
  | { type: "number"; segment: number; said: number; open: boolean }
  | {
      type: "compared";
      segment: number;
      number: number;
      score: number;
      shared: string[];
    }
  | {
      type: "matched";
      segment: number;
      number: number;
      reason: "number" | "title";
    }
  | { type: "none"; segment: number };

/**
 * A strong title match: most of the title's words said, and at least two.
 * "Learn from papers in the reader" is not strong for "the reader should
 * remember where I stopped in a paper": two of its three words is not enough.
 */
const strongTitle = { minScore: 0.7, minShared: 2 };

// Words that open many issue titles and say nothing about which one.
const titleNoise = new Set(
  "add fix make build spec proposal let lets show try keep use issue".split(
    " ",
  ),
);

// Spoken number words, by their place in the list: units[word], tens[word].
const listed = (words: string, step: number, from: number) =>
  Object.fromEntries(
    words
      .split(" ")
      .map((word, i): [string, number] => [word, from + i * step]),
  );
const units: Record<string, number> = listed(
  "one two three four five six seven eight nine ten eleven twelve thirteen " +
    "fourteen fifteen sixteen seventeen eighteen nineteen",
  1,
  1,
);
const tens: Record<string, number> = listed(
  "twenty thirty forty fifty sixty seventy eighty ninety",
  10,
  20,
);

/** "12", "twelve", "forty two", "one hundred and forty six" → the number. */
function numberAt(words: string[], i: number): number | null {
  const word = words[i];
  const hundreds = word === "a" ? 1 : units[word];
  if (hundreds !== undefined && hundreds < 10 && words[i + 1] === "hundred") {
    const rest = words[i + 2] === "and" ? i + 3 : i + 2;
    return hundreds * 100 + (belowHundred(words, rest) ?? 0);
  }
  return belowHundred(words, i);
}

function belowHundred(words: string[], i: number): number | null {
  const word = words[i];
  if (word === undefined) return null;
  if (/^\d+$/.test(word)) return Number(word);
  if (units[word] !== undefined) return units[word];
  if (tens[word] !== undefined) {
    const next = words[i + 1];
    return (
      tens[word] + (next !== undefined && units[next] < 10 ? units[next] : 0)
    );
  }
  return null;
}

/** Issue numbers spoken in the segment: "issue 12", "issue number twelve", "#12". */
export function spokenNumbers(text: string): number[] {
  const found = [...text.matchAll(/#(\d+)/g)].map((m) => Number(m[1]));
  const words = wordsOf(text);
  words.forEach((word, i) => {
    if (word !== "issue" && word !== "ticket") return;
    const at = words[i + 1] === "number" ? i + 2 : i + 1;
    const number = numberAt(words, at);
    if (number !== null) found.push(number);
  });
  return [...new Set(found)];
}

/** A title's words that tell issues apart; the repo's own name is not one of them. */
function contentStems(text: string, repoWords: Set<string>): string[] {
  return [
    ...new Set(
      wordsOf(text)
        .filter(
          (word) =>
            !stopWords.has(word) &&
            !titleNoise.has(word) &&
            !repoWords.has(word),
        )
        .map(stem),
    ),
  ];
}

function scoreTitles(
  text: string,
  repo: string,
  issues: OpenIssue[],
): IssueScore[] {
  const repoWords = new Set(nameParts(repo.split("/").pop() ?? repo));
  const said = new Set(contentStems(text, repoWords));
  return issues
    .map((issue) => {
      const title = contentStems(issue.title, repoWords);
      const shared = title.filter((word) => said.has(word));
      const score = title.length === 0 ? 0 : shared.length / title.length;
      return { ...issue, score: Math.round(score * 100) / 100, shared };
    })
    .sort((a, b) => b.score - a.score || b.shared.length - a.shared.length);
}

function isStrong(score: IssueScore | undefined): boolean {
  return (
    score !== undefined &&
    score.score >= strongTitle.minScore &&
    score.shared.length >= strongTitle.minShared
  );
}

export function matchIssues(
  segments: string[],
  repoMatches: RepoMatch[],
  openIssues: OpenIssues,
  clock?: Clock,
): StageResult<IssueMatch[], IssueMatchingEvent> {
  return runStage("issue-matching", clock, () => {
    const events: IssueMatchingEvent[] = [];
    const output = segments.map((text, segment): IssueMatch => {
      const match = repoMatches[segment];
      const best = match?.top[0];
      const repo = match?.repo ?? (best && best.score > 0 ? best.repo : null);
      const issues = repo ? (openIssues[repo] ?? []) : [];
      const top = repo ? scoreTitles(text, repo, issues).slice(0, 3) : [];
      for (const score of top) {
        events.push({
          type: "compared",
          segment,
          number: score.number,
          score: score.score,
          shared: score.shared,
        });
      }
      for (const said of spokenNumbers(text)) {
        const issue = issues.find((open) => open.number === said);
        events.push({ type: "number", segment, said, open: Boolean(issue) });
        if (issue) {
          events.push({
            type: "matched",
            segment,
            number: said,
            reason: "number",
          });
          return { segment, repo, issue, reason: "number", top };
        }
      }
      const [first, second] = top;
      if (isStrong(first) && !(second && second.score === first.score)) {
        const issue = { number: first.number, title: first.title };
        events.push({
          type: "matched",
          segment,
          number: first.number,
          reason: "title",
        });
        return { segment, repo, issue, reason: "title", top };
      }
      events.push({ type: "none", segment });
      return { segment, repo, issue: null, reason: null, top };
    });
    return { output, events };
  });
}
