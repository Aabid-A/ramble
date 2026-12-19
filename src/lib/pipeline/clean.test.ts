import { describe, expect, it } from "vitest";

import { clean } from "./clean";

const text = (transcription: string, corrections = {}) =>
  clean(transcription, corrections).output;

describe("clean", () => {
  it("removes fillers and reports each one", () => {
    const result = clean("Um, so the radar, uh, digest is slow, you know.", {});
    expect(result.output).toBe("So the radar digest is slow.");
    expect(result.events).toEqual([
      { type: "removed", kind: "filler", text: "Um", word: 0 },
      { type: "removed", kind: "filler", text: "uh", word: 4 },
      { type: "removed", kind: "filler", text: "you know", word: 8 },
    ]);
  });

  it("removes 'like' as a filler but keeps the verb and comparisons", () => {
    expect(text("It's like way too fast.")).toBe("It's way too fast.");
    expect(text("So like, the scroll is slow.")).toBe("So the scroll is slow.");
    expect(text("The scroll, like, jumps.")).toBe("The scroll jumps.");
    expect(text("I like the new scroll.")).toBe("I like the new scroll.");
    expect(text("It looks like a bug.")).toBe("It looks like a bug.");
    expect(text("Make it scroll like the trackpad.")).toBe(
      "Make it scroll like the trackpad.",
    );
    expect(text("I would like a pause gesture.")).toBe(
      "I would like a pause gesture.",
    );
    // The verb stays even when a comma follows it.
    expect(text("I'd like, um, a dark mode.")).toBe("I'd like a dark mode.");
    expect(text("I like, the radar.")).toBe("I like, the radar.");
  });

  it("keeps 'like' before a number, where it means about", () => {
    expect(text("It takes like four seconds.")).toBe(
      "It takes like four seconds.",
    );
    expect(text("After a node drops, like ten seconds.")).toBe(
      "After a node drops, like ten seconds.",
    );
    expect(text("It's like 20 papers.")).toBe("It's like 20 papers.");
    // Set off by commas on both sides, it is the filler even before a number.
    expect(text("It takes, like, ten seconds.")).toBe("It takes ten seconds.");
  });

  it("keeps 'you know' in a question", () => {
    expect(text("Do you know why it fails?")).toBe("Do you know why it fails?");
  });

  it("removes stutters", () => {
    const result = clean("Th- the a-airmouse needs a fix.", {});
    expect(result.output).toBe("The airmouse needs a fix.");
    expect(result.events).toEqual([
      { type: "removed", kind: "stutter", text: "Th-", word: 0 },
      { type: "removed", kind: "stutter", text: "a-", word: 2 },
    ]);
  });

  it("removes repeated words and pairs, across a removed filler", () => {
    expect(text("I want a, a script.")).toBe("I want a script.");
    expect(text("The the, uh, the radar.")).toBe("The radar.");
    expect(text("When I, when I pinch.")).toBe("When I pinch.");
    const result = clean("It should, it should snap.", {});
    expect(result.events).toEqual([
      { type: "removed", kind: "repeat", text: "It should", word: 0 },
    ]);
  });

  it("keeps a repeat that is often grammatical, and repeats across sentences", () => {
    expect(text("I said that that was wrong.")).toBe(
      "I said that that was wrong.",
    );
    expect(text("Fix radar. Radar is slow.")).toBe("Fix radar. Radar is slow.");
  });

  it("applies vocabulary corrections, longest first, and reports them", () => {
    const result = clean("The herder side bar, um, and herder.", {
      herder: "herdr",
      "side bar": "sidebar",
      "herder side bar": "herdr sidebar",
    });
    expect(result.output).toBe("The herdr sidebar, and herdr.");
    expect(result.events.filter((e) => e.type === "corrected")).toEqual([
      {
        type: "corrected",
        heard: "herder side bar",
        meant: "herdr sidebar",
        word: 1,
      },
      { type: "corrected", heard: "herder", meant: "herdr", word: 6 },
    ]);
  });

  it("keeps a sentence end carried by a removed word", () => {
    expect(text("It jumps, uh. Then it stops, um.")).toBe(
      "It jumps. Then it stops.",
    );
  });

  it("returns empty text for a ramble of only fillers", () => {
    expect(text("Um, uh, hmm.")).toBe("");
  });

  it("times the stage with the clock passed in", () => {
    let now = 10;
    const result = clean("Um, radar.", {}, () => (now += 5));
    expect(result).toMatchObject({ stage: "cleaning", ms: 5 });
  });
});
