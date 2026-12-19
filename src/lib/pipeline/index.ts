// The code stages of a ramble (ADR 0002): cleaning, splitting, repo matching
// and issue matching, run in that order on a transcription.
import { clean, type Corrections } from "./clean";
import { matchIssues, type OpenIssues } from "./match-issues";
import { matchRepos, type Candidate, type Nicknames } from "./match-repos";
import { split } from "./split";
import { systemClock, type Clock } from "./stage";

export { clean } from "./clean";
export type { CleaningEvent, Corrections, Removal } from "./clean";
export { split } from "./split";
export type { SplittingEvent } from "./split";
export { clearWinner, matchRepos, scoreRepos } from "./match-repos";
export type {
  Candidate,
  Evidence,
  EvidenceKind,
  Nicknames,
  RepoMatch,
  RepoMatchingEvent,
  RepoScore,
} from "./match-repos";
export { matchIssues, spokenNumbers, strongTitle } from "./match-issues";
export type {
  IssueMatch,
  IssueMatchingEvent,
  IssueScore,
  OpenIssue,
  OpenIssues,
} from "./match-issues";
export type { Clock, StageName, StageResult } from "./stage";

export type StageInputs = {
  candidates: Candidate[];
  vocabulary: { corrections: Corrections; nicknames: Nicknames };
  openIssues: OpenIssues;
};

/** Runs the four code stages on one transcription; each result is kept for the stage panel. */
export function runCodeStages(
  transcription: string,
  { candidates, vocabulary, openIssues }: StageInputs,
  clock: Clock = systemClock,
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
