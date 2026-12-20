// Drift.tsx renders the motes; main.css places and colours each one by its
// place among them, so the two counts must match.
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { MOTES } from "./Drift";

describe("the drift's motes", () => {
  it("has one main.css rule per mote, 1 to MOTES", () => {
    const css = readFileSync(new URL("./main.css", import.meta.url), "utf8");
    const rules = [...css.matchAll(/\.ms-mote:nth-child\((\d+)\)/g)].map((m) =>
      Number(m[1]),
    );
    expect(rules).toEqual(Array.from({ length: MOTES }, (_, i) => i + 1));
  });
});
