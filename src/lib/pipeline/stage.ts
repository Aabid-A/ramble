// What every stage returns (ADR 0002): its output, how long it took and the
// events the hologram plays. Output and events depend only on the input; the
// clock is passed in so tests get the same timing every run.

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

export const systemClock: Clock = () => performance.now();

export function runStage<Output, Event>(
  stage: StageName,
  clock: Clock,
  work: () => { output: Output; events: Event[] },
): StageResult<Output, Event> {
  const start = clock();
  const { output, events } = work();
  return { stage, output, ms: clock() - start, events };
}
