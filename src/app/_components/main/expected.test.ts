import { describe, expect, it } from "vitest";

import { parseCommand, splitDraftsCommand } from "@/lib/commands/parse";
import { NUMBER_WORDS } from "@/lib/spoken-numbers";

import { answerTo, expectedWords, stillOpen } from "./expected";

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

  it("offers every word of these drafts answers, each of which the parser accepts", () => {
    const words = new Set(expectedWords({ kind: "ramble-answer" }, []));
    const said = [
      "yes",
      "no",
      "cancel",
      "file them",
      "file the drafts",
      "file two",
      "file number two",
      "drop three",
      "drop number three",
      "redo two",
      "redo number two",
      "redo",
    ];
    for (const text of said) {
      const split = splitDraftsCommand(text);
      // Parsed as answerRamble parses a read-back answer (rambles/index.ts).
      // duringUpdate only turns a phrase the parser doesn't know into
      // "unrecognised" instead of a ramble; yes, no and cancel parse the same.
      const parsed = parseCommand(text, {
        repos: [],
        nicknames: {},
        duringUpdate: true,
      });
      const heard =
        (split.command !== null && split.rest === "") ||
        ["yes", "no", "cancel"].includes(parsed.kind);
      expect(heard, text).toBe(true);
      for (const w of text.split(/\s+/)) {
        expect(words.has(w), `${w} in "${text}"`).toBe(true);
      }
    }
  });

  it("offers every word of these update commands, each of which the parser accepts", () => {
    const words = new Set(expectedWords({ kind: "update" }, []));
    const said = [
      "approve number three",
      "approve item two",
      "option two on number three",
      "option one for item four",
      "reply to number four: ok",
      "revise on item one: slower",
      "unblock: go ahead",
      "tell me more",
      "tell me more about number two",
      "next item",
      "say that again",
      "that's enough",
      "stop",
    ];
    for (const text of said) {
      const parsed = parseCommand(text, {
        repos: [],
        nicknames: {},
        duringUpdate: true,
      });
      expect(["ramble", "unrecognised"], text).not.toContain(parsed.kind);
      const head = text.split(":")[0] ?? text;
      for (const w of head.split(/\s+/)) {
        expect(words.has(w), `${w} in "${text}"`).toBe(true);
      }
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

  it('offers only "try again" when drafting failed', () => {
    expect(
      expectedWords({ kind: "ramble-answer", failed: true }, ["radar"]),
    ).toEqual(["try", "again"]);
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

describe("stillOpen keeps a failed ramble's retry", () => {
  it("still expects try again", () => {
    const again = stillOpen({ kind: "ramble-answer", failed: true });
    expect(expectedWords(again, [])).toEqual(["try", "again"]);
  });
});

describe("answerTo", () => {
  const readBack = {
    phase: "readback" as const,
    say: "2 drafts: 1 for radar, 1 for ramble. File them?",
  };

  it("answers the read-back, so its repos bias the hearing", () => {
    const p = answerTo(readBack);
    expect(p).toEqual({ kind: "ramble-answer", question: readBack.say });
    expect(expectedWords(p, ["radar", "ramble", "atlas"])).toEqual(
      expect.arrayContaining(["radar", "ramble"]),
    );
  });

  it("keeps the question under a redo, for the try after it", () => {
    const p = answerTo(readBack, "redo 1:");
    expect(expectedWords(p, ["radar"])).toEqual([]);
    expect(stillOpen(p)).toEqual({
      kind: "ramble-answer",
      question: readBack.say,
    });
  });

  it("expects try again after drafting failed, not the failure's words", () => {
    const p = answerTo({
      phase: "failed",
      say: "Drafting failed. radar is down. Say 'try again'.",
    });
    expect(expectedWords(p, ["radar"])).toEqual(["try", "again"]);
  });

  it("is a bare answer with no ramble", () => {
    expect(answerTo(null)).toEqual({ kind: "ramble-answer" });
  });
});
