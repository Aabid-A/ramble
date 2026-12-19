// The accuracy tests: recorded-style rambles about the owner's real repos, each
// with the repo (and issue) every segment must land on. A misallocation found
// later becomes a new ramble here.
import { describe, expect, it } from "vitest";

import repos from "./fixtures/repos.json";
import fixtures from "./fixtures/rambles.json";
import { runCodeStages, type StageInputs } from "./index";

const inputs: StageInputs = {
  candidates: repos.candidates,
  vocabulary: fixtures.vocabulary,
  openIssues: repos.openIssues,
};

const clock = () => 0;

describe("fixture rambles", () => {
  it("has at least 20 rambles about more than one repo", () => {
    expect(fixtures.rambles.length).toBeGreaterThanOrEqual(20);
    const multi = fixtures.rambles.filter(
      (ramble) => new Set(ramble.segments.map((s) => s.repo)).size > 1,
    );
    expect(multi.length).toBeGreaterThanOrEqual(20);
  });

  it.each(fixtures.rambles.map((ramble) => [ramble.id, ramble] as const))(
    "%s: every segment lands on the expected repo",
    (_, ramble) => {
      const { splitting, repoMatching, issueMatching } = runCodeStages(
        ramble.transcription,
        inputs,
        clock,
      );
      const got = splitting.output.map((text, i) => {
        const match = repoMatching.output[i];
        return {
          text,
          status: match.status,
          repo: match.repo,
          top: match.top.map((s) => s.repo),
          issue: issueMatching.output[i].issue?.number ?? null,
        };
      });
      expect(got).toHaveLength(ramble.segments.length);
      ramble.segments.forEach((want, i) => {
        const segment = got[i];
        const where = `segment ${i}: "${segment.text}"`;
        expect(segment.status, where).toBe(want.status);
        if (want.status === "clear")
          expect(segment.repo, where).toBe(want.repo);
        // A close segment goes to the drafting call with its top three; the
        // right repo must be among them.
        else expect(segment.top, where).toContain(want.repo);
        expect(segment.issue, where).toBe("issue" in want ? want.issue : null);
      });
    },
  );
});
