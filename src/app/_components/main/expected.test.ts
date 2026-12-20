import { describe, expect, it } from "vitest";

import { expectedWords } from "./expected";

describe("expectedWords", () => {
  it("covers the draft commands the parser accepts", () => {
    const words = expectedWords({ kind: "ramble-answer" }, []);
    for (const w of ["file", "them", "drafts", "drop", "two", "yes"]) {
      expect(words).toContain(w);
    }
  });

  it("lists only the repos the question offers", () => {
    const words = expectedWords(
      { kind: "ramble-answer", question: "Which repo: radar or ramble?" },
      ["radar", "ramble", "atlas"],
    );
    expect(words).toContain("radar");
    expect(words).toContain("ramble");
    expect(words).not.toContain("atlas");
  });

  it("has nothing for a ramble", () => {
    expect(expectedWords({ kind: "ramble" }, ["radar"])).toEqual([]);
  });
});
