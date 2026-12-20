import { describe, expect, it } from "vitest";

import { matchRepos, scoreRepos, type Candidate } from "./match-repos";

const repo = (
  name: string,
  seedWords: string[] = [name],
  focused = false,
): Candidate => ({ fullName: `owner/${name}`, name, seedWords, focused });
const candidates = [
  repo("airmouse", ["airmouse", "pinch", "clutch", "pointer", "fist"]),
  repo("radar"),
  repo("herdr-config", ["herdr", "config"]),
  repo("herdr-sandbox", ["herdr", "sandbox"]),
  repo("portfolio-website", ["portfolio", "website"]),
  repo("ramble", ["ramble", "issue", "stage panel"]),
];
const top = (text: string, nicknames = {}, list = candidates) =>
  scoreRepos(text, list, nicknames)[0];

describe("scoreRepos", () => {
  it("scores every candidate, best first", () => {
    const scores = scoreRepos("Radar needs a dark mode.", candidates, {});
    expect(scores).toHaveLength(candidates.length);
    expect(scores[0]).toMatchObject({ repo: "owner/radar", score: 0.95 });
    expect(scores.slice(1).every((s) => s.score === 0)).toBe(true);
  });

  it("finds a name written as words or in another case", () => {
    expect(top("The Air Mouse scroll").repo).toBe("owner/airmouse");
    expect(top("the portfolio website hero").evidence[0]).toMatchObject({
      kind: "name",
      heard: "portfolio website",
    });
  });

  it("finds nicknames from the vocabulary", () => {
    const best = top("The hand thing needs a pause.", {
      "the hand thing": "airmouse",
    });
    expect(best).toMatchObject({ repo: "owner/airmouse", score: 0.95 });
    expect(best.evidence[0].kind).toBe("nickname");
  });

  it("finds a misspelling by spelling and by sound", () => {
    expect(top("The rader explore page")).toMatchObject({
      repo: "owner/radar",
      evidence: [{ kind: "sound", heard: "rader" }],
    });
    const fuzzy = top("Herder config needs my keys.");
    expect(fuzzy.repo).toBe("owner/herdr-config");
    expect(fuzzy.evidence[0]).toMatchObject({
      kind: "fuzzy",
      heard: "herder config",
    });
  });

  it("adds up seed words, so each extra one adds less", () => {
    const one = top("The pinch is slow.").score;
    const two = top("The pinch and the clutch are slow.").score;
    const three = top("The pinch, the clutch and the pointer are slow.").score;
    expect(one).toBe(0.35);
    expect(two).toBeGreaterThan(one);
    expect(three - two).toBeLessThan(two - one);
  });

  it("weighs a seed word shared by several repos less", () => {
    const scores = scoreRepos("Herdr should show the agent.", candidates, {});
    expect(scores.slice(0, 2).map((s) => s.score)).toEqual([0.33, 0.33]);
  });

  it("ignores seed words too generic to mean one repo", () => {
    expect(top("File an issue for this.").score).toBe(0);
    expect(top("The stage panel is empty.").repo).toBe("owner/ramble");
  });

  it("with focus on, counts only names for repos outside it", () => {
    const focused = candidates.map((c) =>
      c.name === "radar" ? { ...c, focused: true } : c,
    );
    expect(top("The pinch is slow.", {}, focused).score).toBe(0);
    expect(top("Airmouse pinch is slow.", {}, focused).repo).toBe(
      "owner/airmouse",
    );
  });
});

describe("scoreRepos with no evidence", () => {
  const none = "The weather is nice today.";
  const at = (name: string, pushedAt: string, focused = false) => ({
    ...repo(name, [name], focused),
    pushedAt,
  });

  it("ranks the focused repos first", () => {
    const list = [
      at("alpha", "2026-01-01T00:00:00Z"),
      at("beta", "2026-01-01T00:00:00Z", true),
      at("gamma", "2026-01-01T00:00:00Z", true),
    ];
    expect(scoreRepos(none, list, {}).map((s) => s.repo)).toEqual([
      "owner/beta",
      "owner/gamma",
      "owner/alpha",
    ]);
  });

  it("with no focus, ranks by the most recent push, not alphabetically", () => {
    const list = [
      at("alpha", "2026-01-01T00:00:00Z"),
      at("beta", "2026-03-01T00:00:00Z"),
      at("gamma", "2026-02-01T00:00:00Z"),
    ];
    expect(scoreRepos(none, list, {}).map((s) => s.repo)).toEqual([
      "owner/beta",
      "owner/gamma",
      "owner/alpha",
    ]);
  });

  it("a named repo still beats focus", () => {
    const list = [
      at("alpha", "2026-01-01T00:00:00Z"),
      at("beta", "2026-01-01T00:00:00Z", true),
    ];
    expect(scoreRepos("Alpha needs a fix.", list, {})[0].repo).toBe(
      "owner/alpha",
    );
  });
});

describe("matchRepos focus fallback", () => {
  it("files a segment with no evidence to the one focused repo, clear", () => {
    const list = candidates.map((c) =>
      c.name === "ramble" ? { ...c, focused: true } : c,
    );
    const result = matchRepos(["The weather is nice today."], list, {});
    expect(result.output[0]).toMatchObject({
      repo: "owner/ramble",
      status: "clear",
    });
    expect(result.events).toContainEqual({
      type: "picked",
      segment: 0,
      repo: "owner/ramble",
    });
  });

  it("asks when several repos are focused and the segment has no evidence", () => {
    const list = candidates.map((c) =>
      c.name === "ramble" || c.name === "radar" ? { ...c, focused: true } : c,
    );
    const result = matchRepos(["The weather is nice today."], list, {});
    expect(result.output[0]).toMatchObject({ repo: null, status: "close" });
    expect(
      result.output[0].top
        .slice(0, 2)
        .map((s) => s.repo)
        .sort(),
    ).toEqual(["owner/radar", "owner/ramble"]);
  });

  it("still picks a named repo when exactly one is focused", () => {
    const list = candidates.map((c) =>
      c.name === "ramble" ? { ...c, focused: true } : c,
    );
    const result = matchRepos(["Radar needs a dark mode."], list, {});
    expect(result.output[0].repo).toBe("owner/radar");
  });
});

describe("matchRepos", () => {
  it("picks a clear winner: at least 0.6 and 0.2 ahead", () => {
    const result = matchRepos(["Radar needs a dark mode."], candidates, {});
    expect(result.output[0]).toMatchObject({
      repo: "owner/radar",
      status: "clear",
    });
    expect(result.output[0].top).toHaveLength(3);
    expect(result.events).toContainEqual({
      type: "picked",
      segment: 0,
      repo: "owner/radar",
    });
  });

  it("marks a segment close when the top two are near", () => {
    const result = matchRepos(["Herdr needs a new layout."], candidates, {});
    expect(result.output[0]).toMatchObject({ repo: null, status: "close" });
    expect(result.events).toContainEqual({
      type: "close",
      segment: 0,
      repos: ["owner/herdr-config", "owner/herdr-sandbox"],
    });
  });

  it("marks a segment close when the top score is under 0.6", () => {
    const result = matchRepos(["The pinch is slow."], candidates, {});
    expect(result.output[0].status).toBe("close");
  });

  it("reports the evidence of the top three as events, and the stage timing", () => {
    let now = 0;
    const result = matchRepos(
      ["Airmouse pinch is slow."],
      candidates,
      {},
      () => (now += 2),
    );
    expect(result).toMatchObject({ stage: "repo-matching", ms: 2 });
    expect(result.events).toContainEqual({
      type: "evidence",
      segment: 0,
      repo: "owner/airmouse",
      evidence: {
        kind: "seed",
        heard: "pinch",
        matched: "pinch",
        weight: 0.35,
      },
    });
  });
});
