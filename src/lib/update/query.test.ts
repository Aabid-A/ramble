import { describe, expect, it } from "vitest";

import { fetchRepoActivity } from "./query";

const closing = (...refs: [string, number][]) => ({
  nodes: refs.map(([repo, number]) => ({
    number,
    repository: { nameWithOwner: repo },
  })),
});

describe("fetchRepoActivity", () => {
  it("keeps only this repo's closing issues, case aside", async () => {
    const answer = {
      data: {
        viewer: { login: "Aabid-A" },
        repository: {
          defaultBranchRef: null,
          openPullRequests: {
            nodes: [
              {
                number: 41,
                title: "Gather",
                url: "",
                isDraft: false,
                headRefName: "agent/x",
                body: "",
                reviewDecision: null,
                reviewRequests: { nodes: [] },
                closingIssuesReferences: closing(
                  ["aabid-a/RADAR", 20],
                  ["other/repo", 21],
                ),
              },
            ],
          },
          openIssues: { nodes: [] },
          mergedPullRequests: {
            nodes: [
              {
                number: 40,
                title: "Merged",
                url: "",
                mergedAt: "2026-12-19T05:00:00Z",
                closingIssuesReferences: closing(
                  ["other/repo", 22],
                  ["Aabid-A/radar", 23],
                ),
              },
            ],
          },
          closedIssues: { nodes: [] },
        },
      },
    };
    const calls: string[][] = [];
    const activity = await fetchRepoActivity(
      async (args) => {
        calls.push(args);
        return JSON.stringify(answer);
      },
      { owner: "Aabid-A", name: "radar" },
      new Date("2026-12-18T07:40:00Z"),
    );
    expect(activity.openPullRequests[0].closingIssues).toEqual([20]);
    expect(activity.mergedPullRequests[0].closes).toEqual([23]);
    expect(calls[0]).toContain("since=2026-12-18T07:40:00.000Z");
  });

  it("fails as a plain GhError that keeps the parse error as its cause", async () => {
    const failure = fetchRepoActivity(
      async () => "<html>",
      { owner: "Aabid-A", name: "radar" },
      new Date(0),
    );
    await expect(failure).rejects.toMatchObject({
      kind: "failed",
      cause: expect.any(SyntaxError),
    });
  });
});
