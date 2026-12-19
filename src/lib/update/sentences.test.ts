import { describe, expect, it } from "vitest";

import type { UpdateItem } from "./items";
import { buildScript, spokenTime } from "./sentences";

const now = new Date(2026, 11, 19, 10, 0);
const radar = { repoName: "radar", fullName: "Aabid-A/radar" };
const link = (number: number, title: string) => ({
  ...radar,
  number,
  title,
  url: "",
});

describe("spokenTime", () => {
  it("says the clock, then the day when it isn't today", () => {
    expect(spokenTime(new Date(2026, 11, 19, 7, 5), now)).toBe("07:05");
    expect(spokenTime(new Date(2026, 11, 18, 7, 40), now)).toBe(
      "07:40 yesterday",
    );
    expect(spokenTime(new Date(2026, 11, 14, 23, 0), now)).toBe(
      "23:00 on Monday",
    );
    expect(spokenTime(new Date(2026, 11, 3, 9, 30), now)).toBe(
      "09:30 on 3 December",
    );
  });
});

describe("buildScript", () => {
  const since = new Date(2026, 11, 18, 7, 40);

  it("reads a short update in full, with one item's grammar singular", () => {
    const items: UpdateItem[] = [
      { ...link(9, "Plan"), kind: "decisions", decisions: 1 },
      { ...link(4, "Fix the sweep"), kind: "in-progress" },
      { ...link(3, "Speed"), kind: "merged" },
    ];
    expect(buildScript(items, [], since, now, 1)).toEqual({
      countLine: "Since 07:40 yesterday: 1 needs you, 1 in flight, 1 done.",
      sentences: [
        "Since 07:40 yesterday: 1 needs you, 1 in flight, 1 done.",
        "1. radar: plan PR 9 has 1 decision for you.",
        "radar: an agent is working on issue 4, 'Fix the sweep'.",
        "radar: merged 'Speed'.",
        "That's everything since 07:40 yesterday.",
      ],
      short: false,
      itemSentences: [
        "1. radar: plan PR 9 has 1 decision for you.",
        "radar: an agent is working on issue 4, 'Fix the sweep'.",
        "radar: merged 'Speed'.",
      ],
    });
  });

  it("turns a long Done into a count and leaves out a part with none", () => {
    const items: UpdateItem[] = Array.from({ length: 30 }, (_, i) => ({
      ...link(i + 1, `Merged change number ${i + 1}`),
      kind: "merged" as const,
    }));
    const script = buildScript(items, [], since, now, 1);
    expect(script.short).toBe(true);
    expect(script.sentences).toEqual([
      "Since 07:40 yesterday: 0 need you, 0 in flight, 30 done.",
      "30 done; the full list is on screen.",
      "That's everything since 07:40 yesterday.",
    ]);
  });

  it("never shortens Needs you, however long", () => {
    const items: UpdateItem[] = Array.from({ length: 30 }, (_, i) => ({
      ...link(i + 1, `A long issue title that needs the owner ${i}`),
      kind: "needs-human" as const,
    }));
    const script = buildScript(items, [], since, now, 1);
    expect(script.short).toBe(false);
    expect(script.sentences).toHaveLength(32);
    expect(script.sentences[30]).toBe(
      "30. radar: issue 30, 'A long issue title that needs the owner 29', needs you.",
    );
  });

  it("says nothing is new when every repo answered", () => {
    expect(buildScript([], [], since, now, 2).sentences).toEqual([
      "Nothing new since 07:40 yesterday.",
    ]);
  });

  it("says nothing else is new when some repos couldn't be checked", () => {
    const script = buildScript([], ["radar"], since, now, 1);
    expect(script.countLine).toBe("Nothing else new since 07:40 yesterday.");
    expect(script.sentences).toEqual([
      "Couldn't check radar.",
      "Nothing else new since 07:40 yesterday.",
    ]);
  });

  it("doesn't claim nothing is new when no repo could be checked", () => {
    const script = buildScript([], ["radar", "Herdr"], since, now, 0);
    expect(script.countLine).toBe("Couldn't check any repo.");
    expect(script.sentences).toEqual([
      "Couldn't check radar.",
      "Couldn't check Herdr.",
    ]);
  });

  it("says a Herdr agent with no tab label without empty quotes", () => {
    const items: UpdateItem[] = [
      { ...radar, kind: "herdr-blocked", where: "" },
      { ...radar, kind: "herdr-working", where: "  " },
    ];
    expect(buildScript(items, [], since, now, 1).itemSentences).toEqual([
      "1. radar: a Herdr agent is blocked.",
      "radar: a Herdr agent is working.",
    ]);
  });
});
