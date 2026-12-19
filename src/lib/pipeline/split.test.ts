import { describe, expect, it } from "vitest";

import type { Candidate } from "./match-repos";
import { split } from "./split";

const repo = (name: string, seedWords: string[] = [name]): Candidate => ({
  fullName: `owner/${name}`,
  name,
  seedWords,
  focused: false,
});
const candidates = [
  repo("airmouse", ["airmouse", "pinch", "clutch", "pointer", "scroll"]),
  repo("radar"),
  repo("herdr-config", ["herdr", "config"]),
  repo("herdr-sandbox", ["herdr", "sandbox"]),
];
const segments = (text: string) => split(text, candidates, {}).output;

describe("split", () => {
  it("keeps adjacent sentences about the same repo together", () => {
    expect(
      segments(
        "Airmouse scroll is too fast. It should slow down when I pinch.",
      ),
    ).toEqual([
      "Airmouse scroll is too fast. It should slow down when I pinch.",
    ]);
  });

  it("cuts where a sentence names a different repo", () => {
    const result = split(
      "Airmouse scroll is too fast. It jumps. Radar needs a dark mode.",
      candidates,
      {},
    );
    expect(result.output).toEqual([
      "Airmouse scroll is too fast. It jumps.",
      "Radar needs a dark mode.",
    ]);
    expect(result.events).toContainEqual({
      type: "cut",
      before: 2,
      reason: "repo",
      from: "owner/airmouse",
      to: "owner/radar",
    });
  });

  it("cuts where the topic moves to another repo's words", () => {
    expect(
      segments(
        "Radar needs a dark mode. The clutch, the pinch and the pointer lag.",
      ),
    ).toEqual([
      "Radar needs a dark mode.",
      "The clutch, the pinch and the pointer lag.",
    ]);
  });

  it("cuts where two seed words move the topic, under the 0.6 of a clear winner", () => {
    // airmouse scores 0.58 from "clutch" and "pointer": not clear, but a move.
    expect(
      segments("Radar needs a dark mode. The clutch and the pointer lag."),
    ).toEqual(["Radar needs a dark mode.", "The clutch and the pointer lag."]);
  });

  it("keeps a sentence with one seed word of another repo in the segment (a known limit)", () => {
    // airmouse scores 0.35 from "pointer" alone: too little to cut on.
    expect(segments("Radar needs a dark mode. The pointer lags.")).toEqual([
      "Radar needs a dark mode. The pointer lags.",
    ]);
  });

  it("cuts at also, oh and and another thing, even for the same repo", () => {
    const result = split(
      "Radar needs a dark mode. Also radar should export. Oh and radar is slow. Another thing for radar: tags.",
      candidates,
      {},
    );
    expect(result.output).toEqual([
      "Radar needs a dark mode.",
      "Radar should export.",
      "Radar is slow.",
      "Another thing for radar: tags.",
    ]);
    expect(
      result.events.flatMap((e) =>
        e.type === "cut" && e.reason === "cue" ? [e.cue] : [],
      ),
    ).toEqual(["also", "oh and", "another thing"]);
  });

  it("cuts at a cue inside a sentence, but not at 'also' in the middle of a clause", () => {
    expect(
      segments("Radar needs a dark mode, oh and airmouse needs a clutch."),
    ).toEqual(["Radar needs a dark mode.", "Airmouse needs a clutch."]);
    expect(
      segments("Radar needs a dark mode, also airmouse needs a clutch."),
    ).toEqual(["Radar needs a dark mode.", "Airmouse needs a clutch."]);
    expect(segments("Radar should also export the marks.")).toEqual([
      "Radar should also export the marks.",
    ]);
  });

  it("ends a close first idea where another repo is named", () => {
    expect(
      segments(
        "So herdr, the sidebar is hard to read. And airmouse needs a clutch.",
      ),
    ).toEqual([
      "So herdr, the sidebar is hard to read.",
      "And airmouse needs a clutch.",
    ]);
  });

  it("keeps an opening with no repo in the first idea", () => {
    expect(segments("Okay, two things. Radar needs a dark mode.")).toEqual([
      "Okay, two things. Radar needs a dark mode.",
    ]);
  });

  it("returns no segments for empty text", () => {
    expect(segments("")).toEqual([]);
  });
});
