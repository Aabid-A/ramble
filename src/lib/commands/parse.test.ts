import { describe, expect, it } from "vitest";

import { DIDNT_GET_THAT, parseCommand, splitDraftsCommand } from "./index";
import type { ParseContext } from "./types";

const radar = { owner: null, name: "radar" };
const airmouse = { owner: null, name: "airmouse" };
const cv = { owner: null, name: "cv" };
const context: ParseContext = {
  repos: [radar, airmouse, cv, { owner: null, name: "portfolio-website" }],
  nicknames: { "the hand thing": "airmouse" },
  duringUpdate: false,
};
const current = { kind: "current" } as const;
const parse = (text: string, over: Partial<ParseContext> = {}) =>
  parseCommand(text, { ...context, ...over });

describe("commands", () => {
  it.each([
    ["Next.", "next"],
    ["repeat", "repeat"],
    ["Stop", "stop"],
    ["That's enough.", "enough"],
    ["That’s enough", "enough"],
    ["Yes.", "yes"],
    ["no", "no"],
    ["Cancel.", "cancel"],
    ["File them.", "file-all"],
    ["forget that", "forget"],
    ["History off.", "history-off"],
    ["history on", "history-on"],
    ["Try again.", "try-again"],
    ["focus off", "focus-off"],
  ])("%s is %s", (text, kind) => {
    expect(parse(text)).toEqual({ kind });
  });

  it("reads words after reply, revise and unblock", () => {
    expect(parse("Revise: make the sweep slower.")).toEqual({
      kind: "revise",
      target: current,
      words: "make the sweep slower",
    });
    expect(parse("reply, looks good to me")).toMatchObject({
      kind: "reply",
      words: "looks good to me",
    });
    expect(parse("unblock: use the staging key")).toMatchObject({
      kind: "unblock",
      words: "use the staging key",
    });
  });

  it("reads a target after the verb", () => {
    expect(parse("revise on number 3: slower")).toMatchObject({
      target: { kind: "number", n: 3 },
    });
    expect(parse("reply to the radar one: yes")).toMatchObject({
      target: { kind: "repo", repo: radar },
    });
    expect(parse("approve that")).toEqual({ kind: "approve", target: current });
    expect(parse("Approve number three.")).toEqual({
      kind: "approve",
      target: { kind: "number", n: 3 },
    });
    expect(parse("approve the radar one")).toMatchObject({
      target: { kind: "repo", repo: radar },
    });
    expect(parse("tell me more")).toEqual({
      kind: "tell-more",
      target: current,
    });
    expect(parse("tell me more about number 2")).toMatchObject({
      target: { kind: "number", n: 2 },
    });
  });

  it("reads option labels", () => {
    expect(parse("Option B.")).toEqual({
      kind: "option",
      target: current,
      option: "B",
    });
    expect(parse("option 2")).toMatchObject({ option: "2" });
    expect(parse("option two on number 4")).toMatchObject({
      option: "2",
      target: { kind: "number", n: 4 },
    });
  });

  it("reads which drafts to file, drop and redo", () => {
    expect(parse("file 1 and 3")).toEqual({ kind: "file", numbers: [1, 3] });
    expect(parse("File one, two and three.")).toEqual({
      kind: "file",
      numbers: [1, 2, 3],
    });
    expect(parse("drop 2")).toEqual({ kind: "drop", numbers: [2] });
    expect(parse("drop number two.")).toEqual({ kind: "drop", numbers: [2] });
    expect(parse("redo 2: the sweep is too fast")).toEqual({
      kind: "redo",
      number: 2,
      words: "the sweep is too fast",
    });
    expect(parse("Redo: make it slower")).toEqual({
      kind: "redo",
      number: null,
      words: "make it slower",
    });
  });

  it("reads number homophones where a number is expected, and only there", () => {
    expect(parse("Drop to.")).toEqual({ kind: "drop", numbers: [2] });
    expect(parse("drop number to")).toEqual({ kind: "drop", numbers: [2] });
    expect(parse("file for")).toEqual({ kind: "file", numbers: [4] });
    expect(parse("file won and two")).toEqual({
      kind: "file",
      numbers: [1, 2],
    });
    expect(parse("Redo to: make it slower")).toEqual({
      kind: "redo",
      number: 2,
      words: "make it slower",
    });
    expect(parse("approve number for")).toMatchObject({
      target: { kind: "number", n: 4 },
    });
    // a "to" later in a list or in a sentence stays a word
    expect(parse("file one to three").kind).toBe("ramble");
    expect(parse("I want to drop for a while").kind).toBe("ramble");
    expect(parse("reply to that: yes")).toMatchObject({ kind: "reply" });
  });

  it("reads watch, stop watching, mute and focus with repo names", () => {
    expect(parse("watch radar")).toEqual({ kind: "watch", repo: radar });
    expect(parse("Watch the radar repo.")).toEqual({
      kind: "watch",
      repo: radar,
    });
    expect(parse("stop watching the CV")).toEqual({
      kind: "mute",
      repo: cv,
    });
    expect(parse("mute air mouse")).toEqual({
      kind: "mute",
      repo: airmouse,
    });
    expect(parse("watch portfolio")).toMatchObject({ kind: "watch" });
    expect(parse("focus on airmouse and radar.")).toEqual({
      kind: "focus",
      repos: [airmouse, radar],
    });
    expect(parse("focus on the hand thing, radar and cv")).toEqual({
      kind: "focus",
      repos: [airmouse, radar, cv],
    });
  });

  it("ignores a nickname of a repo that is not in the list", () => {
    const text = "watch the old thing";
    const stale = { "the old thing": "gone-repo" };
    expect(parse(text, { nicknames: stale })).toEqual({
      kind: "ramble",
      text,
      forced: false,
    });
  });

  it("reaches a real repo spelled like a nickname whose repo is not listed", () => {
    expect(parse("watch radar", { nicknames: { radar: "gone-repo" } })).toEqual(
      { kind: "watch", repo: radar },
    );
  });

  it("reads nicknames and corrections", () => {
    const named = {
      kind: "nickname",
      repo: airmouse,
      nickname: "the hand thing",
    };
    expect(parse("call airmouse the hand thing")).toEqual(named);
    expect(parse('Call airmouse "the hand thing".')).toEqual(named);
    expect(parse("call air mouse the hand thing")).toEqual(named);
    expect(parse("No, I said herdr.")).toEqual({
      kind: "correction",
      meant: "herdr",
    });
    expect(parse("no I said Minaara")).toMatchObject({ meant: "Minaara" });
  });

  it("forces a ramble after ramble:", () => {
    expect(parse("Ramble: next week I want to fix radar")).toEqual({
      kind: "ramble",
      text: "next week I want to fix radar",
      forced: true,
    });
    expect(parse("ramble: yes", { duringUpdate: true })).toMatchObject({
      kind: "ramble",
      forced: true,
    });
  });

  describe("near-misses stay a ramble", () => {
    it.each([
      "Next week I want the radar sweep slower.",
      "No, that is not what the sweep should do.",
      "Yes the sweep should be slower and the colours dimmer.",
      "Stop the radar from jittering when it idles.",
      "Repeat the sweep animation twice.",
      "Revise the landing page copy for airmouse.",
      "Reply to the user when the build ends.",
      "Option to filter by repo on the radar screen.",
      "Approve the new design for airmouse.",
      "Watch out for the sweep timing.",
      "Call me when the build is done.",
      "Focus on getting the sweep right.",
      "File the issue about the sweep.",
      "Drop the sweep idea.",
      "Redo the landing page.",
      "Mute the sound on the radar page.",
      "History of the sweep is long.",
      "Try again later with a slower sweep.",
      "Tell me more about how the sweep works.",
      "Focus on radar and the weather",
    ])("%s", (text) => {
      expect(parse(text)).toEqual({ kind: "ramble", text, forced: false });
    });
  });

  it("answers an unknown phrase during the update with the spec's line", () => {
    expect(parse("make the sweep slower", { duringUpdate: true })).toEqual({
      kind: "unrecognised",
      say: DIDNT_GET_THAT,
    });
    expect(DIDNT_GET_THAT).toBe(
      "I didn't get that. Say next, repeat, or reply.",
    );
  });

  it("still reads commands during the update", () => {
    expect(parse("next", { duringUpdate: true })).toEqual({ kind: "next" });
  });
});

describe("a ramble that is a drafts command", () => {
  it.each([
    ["File them.", { kind: "file-all" }],
    ["File the drafts", { kind: "file-all" }],
    ["File the draw.", { kind: "file-all" }],
    ["file 2", { kind: "file", numbers: [2] }],
    ["Drop to.", { kind: "drop", numbers: [2] }],
    ["drop 1", { kind: "drop", numbers: [1] }],
    ["Redo.", { kind: "redo", number: null, words: "" }],
    ["redo 2", { kind: "redo", number: 2, words: "" }],
    ["redo 2: shorter", { kind: "redo", number: 2, words: "shorter" }],
  ])("%s runs and drafts nothing", (text, command) => {
    expect(splitDraftsCommand(text)).toEqual({ command, rest: "" });
  });

  it("drafts only the content after a command", () => {
    expect(
      splitDraftsCommand("File them, and also the login page is broken."),
    ).toEqual({
      command: { kind: "file-all" },
      rest: "the login page is broken.",
    });
  });

  it.each([
    "The login page is broken.",
    "I want to file taxes",
    "Drop the radar sweep, it is slow",
  ])("leaves %s as a ramble", (text) => {
    expect(splitDraftsCommand(text)).toEqual({ command: null, rest: text });
  });
});
