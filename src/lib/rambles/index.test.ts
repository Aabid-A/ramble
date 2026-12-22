import { describe, expect, it } from "vitest";

import type { Draft, Drafter } from "@/lib/drafting";
import { createStore } from "@/lib/store";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  answerRamble,
  currentRamble,
  rerunRamble,
  runRamble,
  type Deps,
} from "./index";

const repos = [
  {
    fullName: "me/airmouse",
    name: "airmouse",
    description: "Hand mouse",
    seedWords: ["airmouse", "pointer"],
    focused: false,
    factory: true,
  },
  {
    fullName: "me/radar",
    name: "radar",
    description: "Repo radar",
    seedWords: ["radar", "sweep"],
    focused: false,
    factory: false,
  },
];

const draft = (over: Partial<Draft>): Draft => ({
  repo: "me/airmouse",
  target: { type: "new" },
  title: "T",
  problem: "P",
  wanted: "W",
  limits: "",
  segmentIds: [0],
  unsure: [],
  ...over,
});

function setup(drafts: Draft[], failRepo?: string) {
  const calls: string[][] = [];
  const store = createStore(mkdtempSync(join(tmpdir(), "ramble-")), {});
  const drafter: Drafter = {
    draft: async () => ({ ok: true, drafts, tokens: { input: 1, output: 1 } }),
    redo: async (_s, _r, _p, words) => ({
      ok: true,
      drafts: [draft({ title: `Redone ${words}` })],
      tokens: { input: 1, output: 1 },
    }),
    explain: async () => ({ ok: false, code: "failed", message: "" }),
  };
  const deps: Deps = {
    transcriber: {
      transcribeNew: async () => ({
        audioId: "a1",
        text: "The airmouse pointer drifts. Also the radar sweep is slow.",
        words: [],
      }),
      retry: async () => {
        throw new Error("unused");
      },
      discard: async () => undefined,
      transcribeSoFar: async () => {
        throw new Error("unused");
      },
      liveOff: async () => null,
    },
    drafter,
    store,
    gh: async (args) => {
      calls.push(args);
      if (failRepo && args.includes(failRepo)) throw new Error("no");
      return args[1] === "create"
        ? `https://github.com/${args[3]}/issues/${30 + calls.length}\n`
        : "https://github.com/x/y/issues/12#issuecomment-1\n";
    },
    watched: async () => repos,
    openIssues: async () => ({}),
  };
  return { deps, calls };
}

async function run(deps: Deps) {
  const events = [];
  for await (const e of runRamble(new Uint8Array([1]), deps)) events.push(e);
  return events;
}

const three = [
  draft({ title: "Drift", segmentIds: [0] }),
  draft({ title: "Scroll", segmentIds: [0] }),
  draft({
    repo: "me/radar",
    target: { type: "comment", issue: 12 },
    segmentIds: [1],
  }),
];

/** What a ramble streams, in order, when every stage runs. */
const EVERY_STAGE = [
  "transcription",
  "stage",
  "stage",
  "stage",
  "stage",
  "drafting",
  "say",
];

describe("a ramble with focus", () => {
  it("files a draft with no evidence to the one focused repo, without asking", async () => {
    const { deps } = setup(three);
    deps.watched = async () =>
      repos.map((r) => ({ ...r, focused: r.name === "radar" }));
    deps.transcriber = {
      ...deps.transcriber,
      transcribeNew: async () => ({
        audioId: "a2",
        text: "The weather is nice today.",
        words: [],
      }),
    };
    const sent: { repo: string | null; close: string[] }[][] = [];
    deps.drafter = {
      ...deps.drafter,
      draft: async (segments) => {
        sent.push(segments.map((s) => ({ repo: s.repo, close: s.close })));
        return {
          ok: true,
          drafts: [draft({ repo: "me/radar" })],
          tokens: { input: 1, output: 1 },
        };
      },
    };
    const events = await run(deps);
    expect(events.at(-1)).toMatchObject({ ramble: { phase: "readback" } });
    expect(sent[0]).toEqual([{ repo: "me/radar", close: [] }]);
  });
});

describe("a ramble", () => {
  it("streams the stages, reads back, and files two issues and a comment after yes", async () => {
    const { deps, calls } = setup(three);
    const events = await run(deps);
    expect(events.map((e) => e.type)).toEqual(EVERY_STAGE);
    const last = events.at(-1);
    expect(last).toMatchObject({
      say: "3 drafts: 2 for airmouse, 1 for radar. File them?",
    });
    expect(calls).toEqual([]);

    const filed = await answerRamble("yes", deps);
    expect(filed.say).toBe(
      "Filed 3: airmouse #31, airmouse #32, radar comment on #12.",
    );
    expect(calls).toHaveLength(3);
    expect(calls[0]).toEqual([
      "issue",
      "create",
      "--repo",
      "me/airmouse",
      "--title",
      "Drift",
      "--body",
      expect.stringContaining("### Problem\n\nP"),
      "--label",
      "idea",
    ]);
    expect(calls[0]?.[7]).toContain("- [ ] Direction is set");
    expect(calls[0]?.[7]).toContain("<summary>From a ramble</summary>");
    expect(calls[2]).toEqual([
      "issue",
      "comment",
      "12",
      "--repo",
      "me/radar",
      "--body",
      expect.not.stringContaining("Direction is set"),
    ]);
    expect(await currentRamble(deps)).toBeNull();
  });

  it("keeps drafts across a reload, supports file N, drop N and redo N", async () => {
    const { deps, calls } = setup(three);
    await run(deps);
    expect((await currentRamble(deps))?.drafts).toHaveLength(3);
    expect((await answerRamble("drop 2", deps)).say).toContain("2 drafts");
    expect(
      (await answerRamble("redo 1: shorter", deps)).ramble?.drafts[0]?.draft
        .title,
    ).toBe("Redone shorter");
    const filed = await answerRamble("file 2", deps);
    expect(filed.say).toBe("Filed 1: radar comment on #12.");
    expect(calls).toHaveLength(1);
    expect((await currentRamble(deps))?.drafts).toHaveLength(2);
  });

  it("answers no with nothing written", async () => {
    const { deps, calls } = setup(three);
    await run(deps);
    expect((await answerRamble("no", deps)).say).toContain("Nothing filed");
    expect(calls).toEqual([]);
  });

  it.each(["yeah, you can add this", "Okay.", "File it."])(
    "files after a natural yes: %s",
    async (text) => {
      const { deps, calls } = setup(three);
      await run(deps);
      expect((await answerRamble(text, deps)).say).toMatch(/^Filed 3/);
      expect(calls).toHaveLength(3);
    },
  );

  it.each(["nah", "leave it", "no, don't file that", "yeah no, leave it"])(
    "keeps the drafts after a natural no: %s",
    async (text) => {
      const { deps, calls } = setup(three);
      await run(deps);
      expect((await answerRamble(text, deps)).say).toContain("Nothing filed");
      expect((await currentRamble(deps))?.drafts).toHaveLength(3);
      expect(calls).toEqual([]);
    },
  );

  it.each([
    "yes, but change the title",
    "yeah, also add a dark mode",
    "okay wait",
    "file it under radar",
    "I don't know, sure I guess",
    "file them, and also add a dark mode",
    "Okay?",
    "Yes?",
    "You can file it?",
    "File them?",
    "File them?!",
    "File them? Um.",
    "Yes?...",
  ])("writes nothing for %s and says what it can do", async (text) => {
    const { deps, calls } = setup(three);
    await run(deps);
    const answered = await answerRamble(text, deps);
    expect(answered.say).toBe(
      "Nothing filed yet. Say yes to file, or redo and what to change.",
    );
    expect((await currentRamble(deps))?.drafts).toHaveLength(3);
    expect(calls).toEqual([]);
  });

  it("files nothing for a questioning 'file 1?'", async () => {
    const { deps, calls } = setup(three);
    await run(deps);
    await answerRamble("file 1?", deps);
    expect(calls).toEqual([]);
  });

  it("reports a partial failure and retries the failed draft on 'file them'", async () => {
    const { deps } = setup(three, "me/radar");
    await run(deps);
    const first = await answerRamble("yes", deps);
    expect(first.say).toMatch(/^Filed 2 of 3\. radar didn't go through/);
    expect(first.say).toContain("Say 'file them' to retry radar.");
    const retried = await answerRamble("file them", deps);
    expect(retried.say).toMatch(/^Filed 0 of 1/);
    expect(
      (await currentRamble(deps))?.drafts.filter((d) => d.status === "pending"),
    ).toHaveLength(1);
  });

  it("asks '{A} or {B}?' for an unsure draft and saves the answer as a nickname", async () => {
    const { deps, calls } = setup([
      draft({ repo: null, unsure: ["me/airmouse", "me/radar"] }),
    ]);
    const events = await run(deps);
    expect(events.at(-1)).toMatchObject({ say: "airmouse or radar?" });
    const asked = await answerRamble("the hand mouse", deps);
    expect(asked.say).toBe("1 draft: 1 for airmouse. File them?");
    expect((await deps.store.readVocabulary()).nicknames).toEqual({
      "the hand mouse": "airmouse",
    });
    expect(calls).toEqual([]);
  });

  it("keeps the segments when drafting fails", async () => {
    const { deps } = setup(three);
    deps.drafter = {
      ...deps.drafter,
      draft: async (segments) => ({
        ok: false,
        code: "failed",
        message: "Drafting failed.",
        segments,
      }),
    };
    const events = await run(deps);
    expect(events.at(-1)).toMatchObject({
      type: "say",
      say: "Drafting failed.",
    });
    expect((await currentRamble(deps))?.segments.length).toBeGreaterThan(0);
  });

  it("re-runs from cleaning after a word is edited, and saves the correction", async () => {
    const { deps } = setup(three);
    const events = [];
    for await (const e of rerunRamble(
      {
        audioId: "a1",
        transcription: "The air mouse pointer drifts.",
        heard: "Air",
        meant: "airmouse",
      },
      deps,
    ))
      events.push(e);
    expect(events.map((e) => e.type)).toEqual(EVERY_STAGE);
    expect((await deps.store.readVocabulary()).corrections).toEqual({
      air: "airmouse",
    });
    const cleaning = events[1] as Extract<
      (typeof events)[number],
      { type: "stage" }
    >;
    expect(cleaning.stage).toBe("cleaning");
    expect(cleaning.events).toContainEqual(
      expect.objectContaining({
        type: "corrected",
        heard: "air",
        meant: "airmouse",
      }),
    );
  });
});

describe("answering which repo", () => {
  const portal = {
    fullName: "me/portal",
    name: "portal",
    description: "Customer portal",
    seedWords: ["portal"],
    focused: false,
    factory: false,
  };
  const unsure = () =>
    setup([draft({ repo: null, unsure: ["me/airmouse", "me/radar"] })]);

  it("picks a watched repo that was not offered", async () => {
    const { deps } = unsure();
    deps.watched = async () => [...repos, portal];
    await run(deps);
    const answered = await answerRamble("portal", deps);
    expect(answered.say).toBe("1 draft: 1 for portal. File them?");
  });

  it("picks the focused repo for 'the focused one'", async () => {
    const { deps } = unsure();
    deps.watched = async () => [...repos, { ...portal, focused: true }];
    await run(deps);
    const answered = await answerRamble("the focused one", deps);
    expect(answered.say).toBe("1 draft: 1 for portal. File them?");
  });

  it("says one short miss line that names the focused repo", async () => {
    const { deps } = unsure();
    deps.watched = async () =>
      repos.map((r) => ({ ...r, focused: r.name === "radar" }));
    await run(deps);
    const missed = await answerRamble("blah blah", deps);
    expect(missed.say).toBe("I didn't get that. Say a repo name, like radar.");
  });

  it("names the first offered option on a miss when nothing is focused", async () => {
    const { deps } = unsure();
    await run(deps);
    const missed = await answerRamble("blah blah", deps);
    expect(missed.say).toBe(
      "I didn't get that. Say a repo name, like airmouse.",
    );
  });
});

describe("a ramble that is a drafts command", () => {
  const say = (text: string) => async (deps: Deps) => {
    deps.transcriber.transcribeNew = async () => ({
      audioId: "a2",
      text,
      words: [],
    });
    return run(deps);
  };

  it("runs the command and drafts nothing", async () => {
    const { deps, calls } = setup(three);
    await run(deps);
    const events = await say("File the draw.")(deps);
    expect(events.map((e) => e.type)).toEqual(["transcription", "command"]);
    expect(events.at(-1)).toMatchObject({
      say: expect.stringContaining("Filed 3"),
    });
    expect(calls).toHaveLength(3);
  });

  it("says there are no drafts when none wait", async () => {
    const { deps } = setup(three);
    const events = await say("File them.")(deps);
    expect(events.at(-1)).toMatchObject({
      type: "command",
      say: "There are no drafts to file.",
    });
    expect(await currentRamble(deps)).toBeNull();
  });

  it("drafts the content after a command", async () => {
    const { deps, calls } = setup(three);
    await run(deps);
    let drafted = "";
    deps.drafter.draft = async (segments) => {
      drafted = segments.map((s) => s.text).join(" ");
      return { ok: true, drafts: [draft({})], tokens: { input: 1, output: 1 } };
    };
    const events = await say("File them, and also the login page is broken.")(
      deps,
    );
    expect(events.at(-1)?.type).toBe("say");
    expect(drafted).toBe("The login page is broken.");
    expect(drafted).not.toMatch(/file/i);
    expect(calls).toEqual([]);
  });
});
