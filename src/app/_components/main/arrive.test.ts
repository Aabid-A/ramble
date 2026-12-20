// Draft keys decide which cards arrive again; the stagger slots must match the
// rules in main.css.
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { draftKeys, MAX_STAGGER, staggerSlot } from "./arrive";

/** Only what a key is made of: repo, target and title. */
const draft = (title: string, repo: string | null = "me/radar") => ({
  draft: { repo, target: { type: "new" as const }, title },
});

describe("draftKeys", () => {
  it("keeps the others' keys when a draft is dropped", () => {
    const drafts = [draft("One"), draft("Two"), draft("Three")];
    const keys = draftKeys(drafts);
    expect(draftKeys([drafts[0]!, drafts[2]!])).toEqual([keys[0], keys[2]]);
  });

  it("gives a redone draft a new key and leaves the rest alone", () => {
    const drafts = [draft("One"), draft("Two")];
    const keys = draftKeys(drafts);
    const redone = draftKeys([draft("One, shorter"), drafts[1]!]);
    expect(redone[0]).not.toBe(keys[0]);
    expect(redone[1]).toBe(keys[1]);
  });

  it("gives a new key once the repo is answered", () => {
    expect(draftKeys([draft("One", null)])).not.toEqual(
      draftKeys([draft("One")]),
    );
  });

  it("tells twins apart", () => {
    const keys = draftKeys([draft("One"), draft("One")]);
    expect(new Set(keys).size).toBe(2);
  });
});

describe("staggerSlot", () => {
  it("caps at MAX_STAGGER", () => {
    expect(staggerSlot(2)).toBe(2);
    expect(staggerSlot(MAX_STAGGER + 3)).toBe(MAX_STAGGER);
  });

  it("has one main.css rule per slot, 1 to MAX_STAGGER", () => {
    const css = readFileSync(new URL("./main.css", import.meta.url), "utf8");
    const slots = [...css.matchAll(/\.ms-arrive\[data-order="(\d+)"\]/g)].map(
      (m) => Number(m[1]),
    );
    expect(slots).toEqual(Array.from({ length: MAX_STAGGER }, (_, i) => i + 1));
  });
});
