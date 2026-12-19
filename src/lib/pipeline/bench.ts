// The speed bench for the local stages and the update's templating (TESTING.md →
// Speed budgets). Runs cleaning, splitting and matching over the fixture rambles,
// then the update's sentence templates, and prints p95 milliseconds as JSON on
// its last line (plus the run counts) for scripts/perf-check.py. Run: `npx tsx src/lib/pipeline/bench.ts`.
import { performance } from "node:perf_hooks";

import type { UpdateItem } from "@/lib/update/items";
import { buildScript } from "@/lib/update/sentences";

import repos from "./fixtures/repos.json";
import fixtures from "./fixtures/rambles.json";
import { runCodeStages, type StageInputs } from "./index";

/** Passes over every fixture ramble, after a warm-up pass that isn't timed. */
const ROUNDS = 200;
const WARM_UP = 20;
/** Calls to the update's templating, timed one by one. */
const TEMPLATE_CALLS = 2000;

const inputs: StageInputs = {
  candidates: repos.candidates,
  vocabulary: fixtures.vocabulary,
  openIssues: repos.openIssues,
};

/** The nearest-rank 95th percentile of the samples, in the same unit. */
function p95(samples: number[]): number {
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(0.95 * sorted.length) - 1)];
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

function timeEach(work: () => void, rounds: number): number[] {
  const samples: number[] = [];
  for (let i = 0; i < rounds; i++) {
    const start = performance.now();
    work();
    samples.push(performance.now() - start);
  }
  return samples;
}

// The same items in each call: a short update with every kind, repeated so
// the templating does real work (about 40 items, in part order).
const repo = { repoName: "radar", fullName: "Aabid-A/radar" };
const linked = (number: number, title: string) => ({
  ...repo,
  number,
  title,
  url: "",
});
const UPDATE_ITEMS: UpdateItem[] = [
  ...Array.from({ length: 8 }, (_, i) => ({
    ...linked(100 + i, `Needs you ${i}`),
    kind: "review" as const,
  })),
  ...Array.from({ length: 4 }, (_, i) => ({
    ...linked(200 + i, `Plan ${i}`),
    kind: "decisions" as const,
    decisions: 2,
  })),
  ...Array.from({ length: 8 }, (_, i) => ({
    ...linked(300 + i, `In flight ${i}`),
    kind: "in-progress" as const,
  })),
  ...Array.from({ length: 20 }, (_, i) => ({
    ...linked(400 + i, `Merged change ${i}`),
    kind: "merged" as const,
  })),
];
const SINCE = new Date(2026, 11, 18, 7, 40);
const NOW = new Date(2026, 11, 19, 10, 0);

// Stage timings are not the point of the bench's output here: a fixed clock keeps
// the code's own timing calls out of the measurement.
const fixedClock = () => 0;

const rambles = fixtures.rambles.map((ramble) => ramble.transcription);

// Warm up both paths so JIT and module loading don't land in the samples.
for (const transcription of rambles) {
  for (let i = 0; i < WARM_UP; i++)
    runCodeStages(transcription, inputs, fixedClock);
}
for (let i = 0; i < WARM_UP; i++) buildScript(UPDATE_ITEMS, [], SINCE, NOW, 3);

// One sample per ramble run: the wall time of the four code stages on it, so a
// single slow ramble shows in the p95 instead of being averaged away.
const pipeline: number[] = [];
for (let round = 0; round < ROUNDS; round++) {
  for (const transcription of rambles) {
    pipeline.push(
      ...timeEach(() => runCodeStages(transcription, inputs, fixedClock), 1),
    );
  }
}

const template = timeEach(
  () => buildScript(UPDATE_ITEMS, [], SINCE, NOW, 3),
  TEMPLATE_CALLS,
);

console.log(
  JSON.stringify({
    p95_ms: round3(p95(pipeline)),
    update_p95_ms: round3(p95(template)),
    rambles: rambles.length,
    rounds: ROUNDS,
    template_calls: TEMPLATE_CALLS,
  }),
);
