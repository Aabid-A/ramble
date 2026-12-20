// The stage panel and the hologram on two recorded rambles: a clear one (fillers,
// a nickname, a vocabulary correction, an issue) and a close one. The streams come
// from the real stages, so tests/e2e/fixtures/stage-rambles.json, which the e2e test
// plays, can't drift from them: RECORD=1 rewrites it.
import { readFileSync, writeFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import repos from "@/lib/pipeline/fixtures/repos.json";
import fixtures from "@/lib/pipeline/fixtures/rambles.json";
import { runCodeStages } from "@/lib/pipeline";
import type { RambleEvent } from "@/lib/rambles";

import { beatsFor, emptyHolo, type Holo } from "../voice-visual/hologram-beats";
import { emptyStages, stagesWith, type StagesState } from "./stages";

const TRANSCRIPTS = {
  clear:
    "So the hand thing, um, needs a right click gesture, like a two finger tap. Oh and, uh, the minara landing page waitlist should ask for a name.",
  close:
    "Um so herdr, uh, I keep losing which pane has the lead agent. And airmouse, the scroll, the scroll should have momentum like a trackpad.",
};

function recorded(text: string): RambleEvent[] {
  const stages = runCodeStages(
    text,
    {
      candidates: repos.candidates,
      vocabulary: fixtures.vocabulary,
      openIssues: repos.openIssues,
    },
    (() => {
      let t = 0;
      return () => (t += 2); // each stage takes 2 ms
    })(),
  );
  const segments = stages.splitting.output;
  const drafts = segments.map((s, i) => ({
    repo: stages.repoMatching.output[i].repo,
    target: { type: "new" as const },
    title: s.split(" ").slice(0, 6).join(" "),
    problem: "",
    wanted: "",
    limits: "",
    segmentIds: [i],
    unsure: stages.repoMatching.output[i].repo
      ? []
      : stages.repoMatching.output[i].top.map((t) => t.repo),
  }));
  return [
    { type: "transcription", audioId: "a1", text, ms: 1900 },
    ...Object.values(stages).map(
      (r) =>
        ({
          type: "stage",
          stage: r.stage,
          output: r.output,
          ms: r.ms,
          events: r.events,
        }) as RambleEvent,
    ),
    {
      type: "drafting",
      ms: 2400,
      drafts,
      tokens: { input: 900, output: 240 },
    } as RambleEvent,
  ];
}

const streams = {
  clear: recorded(TRANSCRIPTS.clear),
  close: recorded(TRANSCRIPTS.close),
};

const FILE = "tests/e2e/fixtures/stage-rambles.json";

it("the e2e fixture is the real stages' output", () => {
  const fresh = JSON.stringify(streams, null, 2) + "\n";
  if (process.env.RECORD) writeFileSync(FILE, fresh); // then run prettier on it
  expect(JSON.parse(readFileSync(FILE, "utf8"))).toEqual(JSON.parse(fresh));
});

const panel = (events: RambleEvent[]): StagesState =>
  events.reduce(stagesWith, emptyStages);
const view = (s: StagesState, name: string) =>
  s.views.find((v) => v.name === name)!;

describe("stage panel", () => {
  it("lists each stage's input, output, tokens and time", () => {
    const s = panel(streams.clear);
    expect(s.transcription).toBe(TRANSCRIPTS.clear);
    expect(view(s, "transcription")).toMatchObject({
      input: "Your recording",
      tokens: 28,
      ms: 1900,
    });
    const cleaning = view(s, "cleaning");
    expect(cleaning.input).toBe(TRANSCRIPTS.clear);
    expect(cleaning.output).not.toMatch(/\bum\b|\buh\b/);
    expect(cleaning.ms).toBe(2);
    expect(cleaning.corrections).toEqual([
      { heard: "minara", meant: "minaara" },
    ]);
    expect(view(s, "splitting").output).toMatch(/^1\. .*\n2\. /);
    expect(view(s, "repo matching").input).toBe(view(s, "splitting").output);
    expect(view(s, "repo matching").output).toMatch(/^1\. airmouse \d\.\d\d/);
    expect(view(s, "drafting")).toMatchObject({ tokens: 1140, ms: 2400 });
  });

  it("marks a close segment", () => {
    const s = panel(streams.close);
    expect(view(s, "repo matching").output).toMatch(/^1\. close: /);
    expect(view(s, "cleaning").corrections).toEqual([]);
  });

  it("starts over on a new transcription", () => {
    const s = panel([...streams.clear, streams.close[0]]);
    expect(s.views.map((v) => v.name)).toEqual(["transcription"]);
  });
});

const play = (events: RambleEvent[]): Holo[] =>
  events
    .flatMap(beatsFor)
    .reduce<Holo[]>((all, beat) => [...all, beat(all.at(-1) ?? emptyHolo)], []);

describe("hologram beats", () => {
  it("plays each stage's events in order", () => {
    const frames = play(streams.clear);
    expect(frames.map((f) => f.label)).toEqual([
      "Tokens",
      "Cleaning",
      "Splitting",
      "Matching repos",
      "Matching repos",
      "Matching issues",
      "Drafting",
    ]);
    const [tokens, cleaning, splitting, lit, scored, issues, cards] = frames;
    expect(tokens.words).toHaveLength(28);
    expect(cleaning.words.filter((w) => w.gone).map((w) => w.text)).toEqual(
      expect.arrayContaining(["um,", "uh,"]),
    );
    expect(cleaning.words.find((w) => w.meant)?.meant).toBe("minaara");
    expect(splitting.segments).toHaveLength(2);
    expect(lit.segments[0].lit.length).toBeGreaterThan(0);
    expect(lit.segments[0].scored).toBe(false);
    expect(scored.segments[0].top).toHaveLength(3);
    expect(scored.segments[0].repo).toBe("Aabid-A/airmouse");
    expect(issues.segments[0].issue).toBe("#15");
    expect(cards.cards.map((c) => c.repo)).toEqual(
      scored.segments.map((s) => s.repo),
    );
  });

  it("leaves a close segment without a repo", () => {
    const scored = play(streams.close)[4];
    expect(scored.segments[0].repo).toBeNull();
    expect(scored.segments[0].top.length).toBeGreaterThan(1);
  });
});
