import { describe, expect, it } from "vitest";

import { similarity, soundCode, stem } from "./text";

describe("soundCode", () => {
  it("gives spellings that sound alike the same code", () => {
    expect(soundCode("airmouse")).toBe(soundCode("air moose"));
    expect(soundCode("herdr")).toBe(soundCode("herder"));
    expect(soundCode("radar")).toBe(soundCode("rader"));
    expect(soundCode("phone")).toBe(soundCode("fone"));
  });

  it("tells different words apart", () => {
    expect(soundCode("radar")).not.toBe(soundCode("ramble"));
    expect(soundCode("airmouse")).not.toBe(soundCode("airport"));
  });
});

describe("similarity", () => {
  it("is 1 for the same text and lower per edit", () => {
    expect(similarity("radar", "radar")).toBe(1);
    expect(similarity("radar", "rader")).toBe(0.8);
  });
});

describe("stem", () => {
  it("meets plurals and -ing forms, leaving short words alone", () => {
    expect(stem("papers")).toBe("paper");
    expect(stem("tracking")).toBe("track");
    expect(stem("bus")).toBe("bus");
  });
});
