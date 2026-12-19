import { describe, expect, it } from "vitest";

import { createHaikuDrafter, type ModelCall, type ModelRequest } from "./haiku";
import type { DraftSegment, RepoInfo } from "./types";

const repos: RepoInfo[] = [
  { fullName: "me/airmouse", description: "Mouse control from a phone" },
  { fullName: "me/radar", description: "A reader for papers" },
  { fullName: "me/portfolio", description: "My portfolio website" },
  { fullName: "me/unrelated", description: "SECRET other repo" },
];

// A 30-second, three-repo ramble after cleaning, splitting and matching.
const segments: DraftSegment[] = [
  {
    id: 0,
    text: "Airmouse should stop the pointer drifting when I rest my hand.",
    repo: "me/airmouse",
    close: [],
    issue: null,
  },
  {
    id: 1,
    text: "Also the pointer drift only happens on the first click.",
    repo: "me/airmouse",
    close: [],
    issue: null,
  },
  {
    id: 2,
    text: "Radar should let me export the marks as a PDF.",
    repo: "me/radar",
    close: [],
    issue: { number: 146, title: "Export a paper with its marks as a PDF" },
  },
  {
    id: 3,
    text: "The home page needs a faster hero, but not more than two seconds.",
    repo: null,
    close: ["me/portfolio", "me/radar"],
    issue: null,
  },
];

const recorded = JSON.stringify({
  drafts: [
    {
      repo: "me/airmouse",
      commentOnIssue: null,
      title: "Stop pointer drift at rest",
      problem: "The pointer drifts when a hand rests.",
      wanted: "No drift at rest.",
      limits: "",
      segmentIds: [0, 1],
      unsure: [],
    },
    {
      repo: "me/radar",
      commentOnIssue: 146,
      title: "Export marks as PDF",
      problem: "Marks are lost in export.",
      wanted: "Export keeps the marks.",
      limits: "",
      segmentIds: [2],
      unsure: [],
    },
    {
      repo: null,
      commentOnIssue: null,
      title: "Faster home page hero",
      problem: "The hero is slow.",
      wanted: "A faster hero.",
      limits: "Under two seconds.",
      segmentIds: [3],
      unsure: ["me/portfolio", "me/radar"],
    },
  ],
});

function fake(text = recorded) {
  const sent: { request: ModelRequest; key: string }[] = [];
  const call: ModelCall = async (request, key) => {
    sent.push({ request, key });
    return { text, tokens: { input: 410, output: 190 } };
  };
  return { call, sent };
}

const readKey = async () => "sk-test";

describe("createHaikuDrafter draft", () => {
  it("asks Haiku 5.5 at low effort for structured JSON, once", async () => {
    const { call, sent } = fake();
    await createHaikuDrafter({ call, readKey }).draft(segments, repos);
    expect(sent).toHaveLength(1);
    const { request, key } = sent[0];
    expect(key).toBe("sk-test");
    expect(request.model).toBe("claude-haiku-5-5");
    expect(request.effort).toBe("low");
    expect(request.schema).toMatchObject({
      required: ["drafts"],
      additionalProperties: false,
    });
  });

  it("sends only the segments, the named repos, the matched issue and fixed instructions", async () => {
    const { call, sent } = fake();
    await createHaikuDrafter({ call, readKey }).draft(segments, repos);
    const { prompt, system } = sent[0].request;
    for (const s of segments) expect(prompt).toContain(s.text);
    expect(prompt).toContain("me/airmouse: Mouse control from a phone");
    expect(prompt).toContain("me/portfolio: My portfolio website");
    expect(prompt).toContain(
      'issue #146 "Export a paper with its marks as a PDF"',
    );
    expect(prompt).not.toContain("unrelated");
    expect(prompt).not.toContain("SECRET");
    expect(system.length).toBeLessThan(900);
  });

  it("keeps a 30-second, three-repo ramble well under 1,500 tokens", async () => {
    const { call, sent } = fake();
    const result = await createHaikuDrafter({ call, readKey }).draft(
      segments,
      repos,
    );
    // About 4 characters a token is generous for English; the schema is
    // sent as structured-output config, not prompt text.
    const { prompt, system } = sent[0].request;
    expect((prompt.length + system.length) / 4).toBeLessThan(1500);
    expect(result.ok).toBe(true);
  });

  it("parses the drafts, tokens and the unsure question", async () => {
    const { call } = fake();
    const result = await createHaikuDrafter({ call, readKey }).draft(
      segments,
      repos,
    );
    if (!result.ok) throw new Error("expected drafts");
    expect(result.tokens).toEqual({ input: 410, output: 190 });
    expect(result.drafts).toHaveLength(3);
    expect(result.drafts[0]).toMatchObject({
      repo: "me/airmouse",
      target: { type: "new" },
      segmentIds: [0, 1],
      limits: "",
    });
    expect(result.drafts[1].target).toEqual({ type: "comment", issue: 146 });
    expect(result.drafts[2]).toMatchObject({
      repo: null,
      unsure: ["me/portfolio", "me/radar"],
      limits: "Under two seconds.",
    });
  });

  it("keeps at most 5 drafts", async () => {
    const one = JSON.parse(recorded).drafts[0];
    const { call } = fake(JSON.stringify({ drafts: Array(7).fill(one) }));
    const result = await createHaikuDrafter({ call, readKey }).draft(
      segments,
      repos,
    );
    expect(result.ok && result.drafts).toHaveLength(5);
  });

  it("returns the no-key message and the segments without calling", async () => {
    const { call, sent } = fake();
    const result = await createHaikuDrafter({
      call,
      readKey: async () => null,
    }).draft(segments, repos);
    expect(sent).toHaveLength(0);
    expect(result).toEqual({
      ok: false,
      code: "no-key",
      message:
        "No Anthropic key. Add it to `~/.ramble/anthropic-key`, then say 'try again'. Your ramble is kept.",
      segments,
    });
  });

  it("returns the failed message and the segments when the call throws", async () => {
    const call: ModelCall = async () => {
      throw new Error("503");
    };
    const result = await createHaikuDrafter({ call, readKey }).draft(
      segments,
      repos,
    );
    expect(result).toEqual({
      ok: false,
      code: "failed",
      message:
        "Drafting failed. Your ramble and its segments are kept. Say 'try again'.",
      segments,
    });
  });

  it.each([
    ["not JSON", "nope"],
    [
      "an unknown repo",
      JSON.stringify({
        drafts: [{ ...JSON.parse(recorded).drafts[0], repo: "me/other" }],
      }),
    ],
    [
      "an unknown segment",
      JSON.stringify({
        drafts: [{ ...JSON.parse(recorded).drafts[0], segmentIds: [9] }],
      }),
    ],
    [
      "an unoffered issue",
      JSON.stringify({
        drafts: [{ ...JSON.parse(recorded).drafts[0], commentOnIssue: 7 }],
      }),
    ],
    [
      "a comment on another repo's issue",
      JSON.stringify({
        drafts: [
          {
            ...JSON.parse(recorded).drafts[1],
            repo: "me/airmouse",
            commentOnIssue: 146,
          },
        ],
      }),
    ],
    [
      "no repo and no options",
      JSON.stringify({
        drafts: [{ ...JSON.parse(recorded).drafts[0], repo: null }],
      }),
    ],
    ["no drafts", JSON.stringify({ drafts: [] })],
  ])("treats %s as a failed call", async (_name, text) => {
    const { call } = fake(text);
    const result = await createHaikuDrafter({ call, readKey }).draft(
      segments,
      repos,
    );
    expect(result).toMatchObject({ ok: false, code: "failed", segments });
  });
});

describe("createHaikuDrafter redo and explain", () => {
  it("redo sends the old draft's segments and the owner's words through the same call", async () => {
    const { call, sent } = fake();
    const drafter = createHaikuDrafter({ call, readKey });
    const first = await drafter.draft(segments, repos);
    if (!first.ok) throw new Error("expected drafts");
    const result = await drafter.redo(
      segments,
      repos,
      first.drafts[1],
      "make it a new issue",
    );
    const { prompt, schema } = sent[1].request;
    expect(schema).toBeDefined();
    expect(prompt).toContain("Radar should let me export");
    expect(prompt).not.toContain("Airmouse should stop");
    expect(prompt).toContain("Owner's correction: make it a new issue");
    expect(result.ok && result.drafts).toHaveLength(1);
  });

  it("explain sends one item and returns plain text with tokens", async () => {
    const { call, sent } = fake("  The PR changes the sweep speed.  ");
    const result = await createHaikuDrafter({ call, readKey }).explain({
      title: "Slow the sweep",
      description: "The sweep is too fast.",
      diffSummary: "2 files, +10 -3",
    });
    expect(sent[0].request.schema).toBeUndefined();
    expect(sent[0].request.prompt).toContain("2 files, +10 -3");
    expect(result).toEqual({
      ok: true,
      text: "The PR changes the sweep speed.",
      tokens: { input: 410, output: 190 },
    });
  });

  it("explain returns the no-key message", async () => {
    const { call } = fake();
    const result = await createHaikuDrafter({
      call,
      readKey: async () => null,
    }).explain({ title: "t", description: "d", diffSummary: "s" });
    expect(result).toMatchObject({ ok: false, code: "no-key" });
  });
});
