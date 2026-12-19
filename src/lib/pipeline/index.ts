// The code stages of a ramble (ADR 0002): cleaning, splitting, repo matching
// and issue matching, run in that order on a transcription.
import { clean, type Corrections } from "./clean";
import { matchIssues, type OpenIssues } from "./match-issues";
import { matchRepos, type Candidate, type Nicknames } from "./match-repos";
import { split } from "./split";
import type { Clock } from "./stage";

export type StageInputs = {
  candidates: Candidate[];
  vocabulary: { corrections: Corrections; nicknames: Nicknames };
  openIssues: OpenIssues;
};

/** Runs the four code stages on one transcription; each result is kept for the stage panel. */
export function runCodeStages(
  transcription: string,
  { candidates, vocabulary, openIssues }: StageInputs,
  clock?: Clock,
) {
  const cleaning = clean(transcription, vocabulary.corrections, clock);
  const splitting = split(
    cleaning.output,
    candidates,
    vocabulary.nicknames,
    clock,
  );
  const repoMatching = matchRepos(
    splitting.output,
    candidates,
    vocabulary.nicknames,
    clock,
  );
  const issueMatching = matchIssues(
    splitting.output,
    repoMatching.output,
    openIssues,
    clock,
  );
  return { cleaning, splitting, repoMatching, issueMatching };
}

export type CodeStages = ReturnType<typeof runCodeStages>;
