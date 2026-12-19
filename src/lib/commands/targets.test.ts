import { describe, expect, it } from "vitest";

import { resolveTarget } from "./index";

const items = [
  { repo: { owner: null, name: "airmouse" }, title: "a" },
  { repo: { owner: null, name: "radar" }, title: "b" },
  { repo: { owner: null, name: "cv" }, title: "c" },
];

describe("resolveTarget", () => {
  it("resolves that to the current item", () => {
    expect(resolveTarget({ kind: "current" }, items, 1)).toEqual({
      ok: true,
      item: items[1],
      index: 1,
    });
  });

  it("asks for a number when nothing is playing", () => {
    expect(resolveTarget({ kind: "current" }, items, null)).toEqual({
      ok: false,
      say: "Nothing is playing. Say a number.",
    });
  });

  it("resolves number 3 to the third item, counting from 1", () => {
    expect(resolveTarget({ kind: "number", n: 3 }, items, 0)).toMatchObject({
      ok: true,
      index: 2,
    });
    expect(resolveTarget({ kind: "number", n: 4 }, items, 0)).toEqual({
      ok: false,
      say: "There is no number 4.",
    });
    expect(resolveTarget({ kind: "number", n: 0 }, items, 0).ok).toBe(false);
  });

  it("resolves the radar one when one item is for radar", () => {
    expect(
      resolveTarget(
        { kind: "repo", repo: { owner: null, name: "radar" } },
        items,
        0,
      ),
    ).toMatchObject({ ok: true, index: 1 });
  });

  it("settles two radar items by the playing one, or asks", () => {
    const two = [
      ...items,
      { repo: { owner: "me", name: "radar" }, title: "d" },
    ];
    const radar = {
      kind: "repo",
      repo: { owner: null, name: "radar" },
    } as const;
    expect(resolveTarget(radar, two, 3)).toMatchObject({ ok: true, index: 3 });
    expect(resolveTarget(radar, two, 0)).toEqual({
      ok: false,
      say: "There is more than one radar item. Say a number.",
    });
  });

  it("says when no item is for that repo", () => {
    expect(
      resolveTarget(
        { kind: "repo", repo: { owner: null, name: "herdr" } },
        items,
        0,
      ),
    ).toEqual({ ok: false, say: "There is no herdr item." });
  });
});
