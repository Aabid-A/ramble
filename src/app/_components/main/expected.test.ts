import { describe, expect, it } from "vitest";

import { UPDATE_WORDS } from "@/lib/commands/words";
import { NUMBER_WORDS } from "@/lib/spoken-numbers";

import { expectedWords, stillOpen } from "./expected";

describe("expectedWords", () => {
  it("covers the draft commands the parser accepts", () => {
    const words = expectedWords({ kind: "ramble-answer" }, []);
    for (const w of ["file", "them", "drafts", "drop", "redo", "yes"]) {
      expect(words).toContain(w);
    }
  });

  it("offers every number a drafts command parses, ten included", () => {
    const words = expectedWords({ kind: "ramble-answer" }, []);
    for (const n of Object.keys(NUMBER_WORDS)) expect(words).toContain(n);
    expect(words).toContain("ten");
  });

  it("uses the update parser's own words for an update answer", () => {
    const words = expectedWords({ kind: "update" }, []);
    expect(words).toEqual(UPDATE_WORDS);
    for (const w of ["next", "repeat", "reply", "revise", "approve"]) {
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

  it("matches repo names as whole words", () => {
    const words = expectedWords(
      { kind: "ramble-answer", question: "Which repo: ramble or atlas-web?" },
      ["ram", "atlas", "atlas-web", "ramble"],
    );
    expect(words).toContain("ramble");
    expect(words).toContain("atlas-web");
    expect(words).not.toContain("ram");
    expect(words).not.toContain("atlas");
  });

  it("gives a redo's free speech no expected words", () => {
    expect(
      expectedWords(
        {
          kind: "ramble-answer",
          prefix: "redo 2:",
          question: "Which repo: radar?",
        },
        ["radar"],
      ),
    ).toEqual([]);
  });

  it("has nothing for a ramble", () => {
    expect(expectedWords({ kind: "ramble" }, ["radar"])).toEqual([]);
  });
});

describe("stillOpen", () => {
  it("keeps the question, so a second try still hears its repos", () => {
    const question = "Which repo: radar or ramble?";
    const again = stillOpen({ kind: "ramble-answer", question });
    expect(again).toEqual({ kind: "ramble-answer", question });
    expect(expectedWords(again, ["radar", "ramble", "atlas"])).toEqual(
      expect.arrayContaining(["radar", "ramble"]),
    );
    expect(expectedWords(again, ["atlas"])).not.toContain("atlas");
  });

  it("drops a redo's prefix", () => {
    expect(stillOpen({ kind: "ramble-answer", prefix: "redo 1:" })).toEqual({
      kind: "ramble-answer",
    });
  });
});
