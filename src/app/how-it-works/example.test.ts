import { describe, expect, it } from "vitest";

import { exampleFor, scoreOf } from "./example";
import { sampleRamble } from "./sample";

describe("exampleFor", () => {
  it("shows repo matching's words, sound-alike codes and sums per segment", () => {
    const ex = exampleFor(sampleRamble, "repo-matching");
    if (ex.kind !== "repo") throw new Error("expected repo");
    expect(ex.segments).toHaveLength(2);
    const second = ex.segments[1];
    expect(second.status).toBe("clear");
    expect(second.text).toMatch(/^And airmouse/);
    expect(second.rows.map((r) => [r.heard, r.code, r.weight])).toEqual([
      ["airmouse", "ARMS", 0.95],
      ["scroll", "SKRL", 0.35],
    ]);
    expect(scoreOf(second, "airmouse")).toBe(0.97);
    expect(ex.segments[0].status).toBe("close");
  });

  it("gives the other stages an input and an output", () => {
    const ex = exampleFor(sampleRamble, "splitting");
    expect(ex).toMatchObject({ kind: "text" });
    if (ex.kind === "text") expect(ex.output).toMatch(/^1\. So herdr/);
  });
});
