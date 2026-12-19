// The accuracy tests: recorded-style rambles about the owner's real repos, each
// with the cleaned text, the segments and the repo (and issue) every segment
// must land on. A misallocation found later becomes a new ramble here.
import { describe, expect, it } from "vitest";

import repos from "./fixtures/repos.json";
import fixtures from "./fixtures/rambles.json";
import { runCodeStages, type StageInputs } from "./index";

const inputs: StageInputs = {
  candidates: repos.candidates,
  vocabulary: fixtures.vocabulary,
  openIssues: repos.openIssues,
};

const run = (transcription: string) =>
  runCodeStages(transcription, inputs, () => 0);

describe("fixture rambles", () => {
  it("has at least 20 rambles about more than one repo", () => {
    const multi = fixtures.rambles.filter(
      (ramble) => new Set(ramble.segments.map((s) => s.repo)).size > 1,
    );
    expect(multi.length).toBeGreaterThanOrEqual(20);
  });

  it.each(fixtures.rambles.map((ramble) => [ramble.id, ramble] as const))(
    "%s: cleaned, split and matched as expected",
    (_, ramble) => {
      const { cleaning, splitting, repoMatching, issueMatching } = run(
        ramble.transcription,
      );
      expect(cleaning.output).toBe(ramble.cleaned);
      expect(splitting.output).toEqual(ramble.segments.map((s) => s.text));
      ramble.segments.forEach((want, i) => {
        const match = repoMatching.output[i];
        const where = `segment ${i}: "${want.text}"`;
        expect(match.status, where).toBe(want.status);
        if (want.status === "clear") {
          expect(match.repo, where).toBe(want.repo);
        } else {
          // Close: no repo is picked, and the expected one is tied for the top
          // score, so the drafting call chooses between it and its equals.
          const best = match.top[0].score;
          const expected = match.top.find((s) => s.repo === want.repo);
          expect(expected?.score, where).toBe(best);
        }
        if ("top" in want) {
          expect(
            match.top.map(({ repo, score }) => ({ repo, score })),
            where,
          ).toEqual(want.top);
        }
        const issue = issueMatching.output[i].issue;
        expect(issue?.number ?? null, where).toBe(
          "issue" in want ? want.issue : null,
        );
        if (issue) expect(issue.repo, where).toBe(want.repo);
      });
    },
  );

  // Rambles the stages get wrong today; each turns green when the gap is fixed.
  it.fails.each(fixtures.knownGaps.map((gap) => [gap.why, gap] as const))(
    "known gap: %s",
    (_, gap) => {
      const { repoMatching } = run(gap.transcription);
      expect(repoMatching.output.map((m) => m.repo)).toEqual(
        gap.segments.map((s) => s.repo),
      );
    },
  );
});
