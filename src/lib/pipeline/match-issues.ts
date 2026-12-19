// Issue matching: finds the open issue a segment is about, if any, in the repo
// it was matched to. See docs/learn/issue-matching.md.
import { nameParts } from "@/lib/repos/parse";
import { readNumber } from "@/lib/spoken-numbers";

import type { RepoMatch } from "./match-repos";
import { runStage, type Clock, type StageResult } from "./stage";
import { round, stem, stopWords, wordsOf } from "./text";

export type OpenIssue = { number: number; title: string };

/** Open issues per repo, keyed by `owner/name`. */
export type OpenIssues = Record<string, OpenIssue[]>;

export type IssueScore = OpenIssue & {
  /** `owner/name` of the repo the issue is in. */
  repo: string;
  /** 0 to 1: the share of the title's words the segment says; 1 for a spoken number. */
  score: number;
  shared: string[];
};

export type IssueMatch = {
  segment: number;
  /**
   * The repos searched: the clear winner, or every repo tied at the top score
   * of a close segment, so a tie broken by name order hides no issue.
   */
  searched: string[];
  /** The strong match and its repo, or null: then the segment becomes a new issue. */
  issue: (OpenIssue & { repo: string }) | null;
  reason: "number" | "title" | null;
  /** The three best titles, best first. */
  top: IssueScore[];
};

export type IssueMatchingEvent =
  | { type: "number"; segment: number; said: number; open: string[] }
  | {
      type: "compared";
      segment: number;
      repo: string;
      number: number;
      score: number;
      shared: string[];
    }
  | {
      type: "matched";
      segment: number;
      repo: string;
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

/** Issue numbers spoken in the segment: "issue 12", "issue number twelve", "#12". */
export function spokenNumbers(text: string): number[] {
  const found = [...text.matchAll(/#(\d+)/g)].map((m) => Number(m[1]));
  const words = wordsOf(text);
  words.forEach((word, i) => {
    if (word !== "issue" && word !== "ticket") return;
    const at = words[i + 1] === "number" ? i + 2 : i + 1;
    const number = readNumber(words, at);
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
  return issues.map((issue) => {
    const title = contentStems(issue.title, repoWords);
    const shared = title.filter((word) => said.has(word));
    const score = title.length === 0 ? 0 : shared.length / title.length;
    return { ...issue, repo, score: round(score), shared };
  });
}

/** The repos to search: the clear winner, or all tied at a close segment's top score. */
function reposToSearch(match: RepoMatch | undefined): string[] {
  if (!match) return [];
  if (match.repo) return [match.repo];
  const best = match.top[0]?.score ?? 0;
  if (best === 0) return [];
  return match.top.filter((s) => s.score === best).map((s) => s.repo);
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
      const searched = reposToSearch(repoMatches[segment]);
      const scores = searched.flatMap((repo) =>
        scoreTitles(text, repo, openIssues[repo] ?? []),
      );
      const top = scores
        .sort((a, b) => b.score - a.score || b.shared.length - a.shared.length)
        .slice(0, 3);
      for (const { repo, number, score, shared } of top) {
        events.push({ type: "compared", segment, repo, number, score, shared });
      }
      const matched = (
        issue: OpenIssue & { repo: string },
        reason: "number" | "title",
      ): IssueMatch => {
        events.push({
          type: "matched",
          segment,
          repo: issue.repo,
          number: issue.number,
          reason,
        });
        const { repo, number, title } = issue;
        return {
          segment,
          searched,
          issue: { repo, number, title },
          reason,
          top,
        };
      };
      for (const said of spokenNumbers(text)) {
        const open = scores.filter((issue) => issue.number === said);
        events.push({
          type: "number",
          segment,
          said,
          open: open.map((issue) => issue.repo),
        });
        // Open in two tied repos: the number can't tell them apart.
        if (open.length === 1) return matched(open[0], "number");
      }
      const [first, second] = top;
      if (isStrong(first) && !(second && second.score === first.score)) {
        return matched(first, "title");
      }
      events.push({ type: "none", segment });
      return { segment, searched, issue: null, reason: null, top };
    });
    return { output, events };
  });
}
