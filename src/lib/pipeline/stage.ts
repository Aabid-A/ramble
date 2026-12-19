// What every stage returns (ADR 0002): its output, how long it took and the
// events the main screen animates while the stages run. Output and events
// depend only on the input; a clock can be passed in so tests get the same
// timing every run.

export type Clock = () => number;

export type StageName =
  "cleaning" | "splitting" | "repo-matching" | "issue-matching";

export type StageResult<Output, Event> = {
  stage: StageName;
  output: Output;
  /** Milliseconds the stage took, by the clock passed in. */
  ms: number;
  events: Event[];
};

export function runStage<Output, Event>(
  stage: StageName,
  clock: Clock = () => performance.now(),
  work: () => { output: Output; events: Event[] },
): StageResult<Output, Event> {
  const start = clock();
  const { output, events } = work();
  return { stage, output, ms: clock() - start, events };
}
