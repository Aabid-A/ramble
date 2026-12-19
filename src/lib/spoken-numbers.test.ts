import { describe, expect, it } from "vitest";

import { readNumber } from "./spoken-numbers";

const read = (text: string) => readNumber(text.split(" "), 0);

describe("readNumber", () => {
  it("reads digits and words to 999", () => {
    expect(read("146")).toBe(146);
    expect(read("twelve")).toBe(12);
    expect(read("forty seven")).toBe(47);
    expect(read("forty")).toBe(40);
    expect(read("one hundred forty six")).toBe(146);
    expect(read("a hundred and twelve")).toBe(112);
    expect(read("two hundred")).toBe(200);
  });

  it("is null for anything else", () => {
    expect(read("seconds")).toBeNull();
    expect(read("a")).toBeNull();
    expect(readNumber([], 0)).toBeNull();
  });
});
