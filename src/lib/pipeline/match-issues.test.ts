import { describe, expect, it } from "vitest";

import { matchIssues } from "./match-issues";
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

describe("spoken issue numbers", () => {
  const numbered = {
    "owner/numbered": [12, 47, 112, 146, 200].map((number) => ({
      number,
      title: `Issue ${number}`,
    })),
  };
  const heardMatch = (text: string) =>
    matchIssues([text], [picked(0, "owner/numbered")], numbered).output[0];
  const heard = (text: string) => heardMatch(text).issue?.number ?? null;

  it("reads digits, words, hundreds and #", () => {
    expect(heard("issue 12")).toBe(12);
    expect(heard("issue number twelve")).toBe(12);
    expect(heard("on issue forty seven please")).toBe(47);
    expect(heard("see #146")).toBe(146);
    expect(heard("issue one hundred forty six")).toBe(146);
    expect(heard("issue a hundred and twelve")).toBe(112);
    expect(heard("issue two hundred")).toBe(200);
  });

  it("reads a number only after issue, ticket or #", () => {
    expect(heard("twelve seconds")).toBeNull();
    expect(heardMatch("ticket forty seven, the camera")).toMatchObject({
      issue: { number: 47 },
      reason: "number",
    });
    expect(heardMatch("see #146")).toMatchObject({ reason: "number" });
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
      open: [],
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

  describe("a close segment", () => {
    // Two repos tied at the top score, as "herdr" ties herdr-config and
    // herdr-sandbox. No tied pair of the owner's repos has open issues today,
    // so these repos and issues are made up.
    const tiedIssues = {
      "owner/herdr-config": [{ number: 3, title: "Keys for splitting panes" }],
      "owner/herdr-sandbox": [
        { number: 3, title: "Reset the sandbox nightly" },
        { number: 7, title: "Show blocked agents in the sidebar" },
      ],
      "owner/radar": [
        { number: 9, title: "Show blocked agents in the sidebar" },
      ],
    };
    const tied: RepoMatch = {
      segment: 0,
      repo: null,
      status: "close",
      top: [
        { repo: "owner/herdr-config", score: 0.33, evidence: [] },
        { repo: "owner/herdr-sandbox", score: 0.33, evidence: [] },
        { repo: "owner/radar", score: 0.1, evidence: [] },
      ],
    };
    const closeMatch = (text: string) =>
      matchIssues([text], [tied], tiedIssues).output[0];

    it("searches every repo tied at the top, not only the first by name", () => {
      expect(
        closeMatch("Herdr should show blocked agents in the sidebar."),
      ).toMatchObject({
        searched: ["owner/herdr-config", "owner/herdr-sandbox"],
        issue: { repo: "owner/herdr-sandbox", number: 7 },
        reason: "title",
      });
      expect(closeMatch("herdr issue 7")).toMatchObject({
        issue: { repo: "owner/herdr-sandbox", number: 7 },
        reason: "number",
      });
    });

    it("matches no number that is open in two tied repos", () => {
      const result = matchIssues(["herdr issue 3"], [tied], tiedIssues);
      expect(result.output[0].issue).toBeNull();
      expect(result.events).toContainEqual({
        type: "number",
        segment: 0,
        said: 3,
        open: ["owner/herdr-config", "owner/herdr-sandbox"],
      });
    });
  });

  it("finds nothing for a segment with no repo", () => {
    expect(match("issue 15", null)).toMatchObject({
      searched: [],
      issue: null,
    });
  });
});
