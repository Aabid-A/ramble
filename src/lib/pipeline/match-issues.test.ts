import { describe, expect, it } from "vitest";

import { matchIssues, spokenNumbers } from "./match-issues";
import type { RepoMatch } from "./match-repos";

const openIssues = {
  "owner/airmouse": [
    { number: 15, title: "Right-click with a Gesture" },
    { number: 10, title: "Click and drag with a Pinch" },
    { number: 24, title: "Scope the rest of airmouse" },
  ],
  "owner/radar": [
    { number: 163, title: "Learn from papers in the reader" },
    { number: 146, title: "Export a paper with its marks as a PDF" },
  ],
};
const picked = (segment: number, repo: string | null): RepoMatch => ({
  segment,
  repo,
  status: repo ? "clear" : "close",
  top: repo ? [{ repo, score: 0.95, evidence: [] }] : [],
});
const match = (text: string, repo: string | null = "owner/airmouse") =>
  matchIssues([text], [picked(0, repo)], openIssues).output[0];

describe("spokenNumbers", () => {
  it("reads digits, words and #", () => {
    expect(spokenNumbers("issue 12")).toEqual([12]);
    expect(spokenNumbers("issue number twelve")).toEqual([12]);
    expect(spokenNumbers("on issue forty seven please")).toEqual([47]);
    expect(spokenNumbers("see #146")).toEqual([146]);
    expect(spokenNumbers("issue one hundred forty six")).toEqual([146]);
    expect(spokenNumbers("issue a hundred and twelve")).toEqual([112]);
    expect(spokenNumbers("issue two hundred")).toEqual([200]);
    expect(spokenNumbers("ten seconds")).toEqual([]);
  });
});

describe("matchIssues", () => {
  it("matches a spoken number of an open issue in the repo", () => {
    expect(match("This is issue 15, make it faster.")).toMatchObject({
      issue: { number: 15 },
      reason: "number",
    });
  });

  it("ignores a spoken number with no open issue in the repo", () => {
    const result = matchIssues(
      ["This is issue 146."],
      [picked(0, "owner/airmouse")],
      openIssues,
    );
    expect(result.output[0].issue).toBeNull();
    expect(result.events).toContainEqual({
      type: "number",
      segment: 0,
      said: 146,
      open: false,
    });
  });

  it("matches a title when most of its words are said", () => {
    expect(match("The right click gesture fires twice.")).toMatchObject({
      issue: { number: 15 },
      reason: "title",
    });
    expect(
      match("Export should keep the marks in the PDF.", "owner/radar").issue
        ?.number,
    ).toBe(146);
  });

  it("does not match a weak title overlap", () => {
    expect(
      match(
        "The reader should remember where I stopped in a paper.",
        "owner/radar",
      ).issue,
    ).toBeNull();
    // The repo's own name says nothing about which issue.
    expect(match("Airmouse needs a rest mode.").issue).toBeNull();
  });

  it("reports the top three titles with scores, strong or not", () => {
    const result = match("The pinch drag is broken.");
    expect(result.issue).toBeNull();
    expect(result.top[0]).toMatchObject({
      number: 10,
      score: 0.67,
      shared: ["drag", "pinch"],
    });
  });

  it("searches the top repo of a close segment", () => {
    const close: RepoMatch = {
      segment: 0,
      repo: null,
      status: "close",
      top: [{ repo: "owner/radar", score: 0.4, evidence: [] }],
    };
    expect(
      matchIssues(["issue 163"], [close], openIssues).output[0],
    ).toMatchObject({ repo: "owner/radar", issue: { number: 163 } });
  });

  it("finds nothing for a segment with no repo", () => {
    expect(match("issue 15", null)).toMatchObject({ repo: null, issue: null });
  });
});
