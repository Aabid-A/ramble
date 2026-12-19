import { describe, expect, it } from "vitest";

import type { UpdateItem } from "@/lib/update/items";

import { isReplyAction, prepareReply, runReply, tellMore } from "./index";

const body = [
  "## Summary",
  "- [ ] not a decision",
  "",
  "## Decisions for you",
  "### 1. Which colour?",
  "- [ ] Orange (recommended): warm",
  "- [ ] Blue: cool",
  "### 2. Where?",
  "- [ ] Here",
  "- [ ] There",
  "",
  "## Assumptions",
  "- None",
].join("\n");

function fakeGh(prBody = body) {
  const calls: string[][] = [];
  const gh = async (args: string[]) => {
    calls.push(args);
    return args[0] === "pr" && args[1] === "view" ? `${prBody}\n` : "";
  };
  return { gh, calls };
}

const pr = {
  kind: "review",
  repoName: "radar",
  fullName: "me/radar",
  number: 5,
  title: "Add x",
  url: "u",
} as UpdateItem;
const plan = { ...pr, kind: "decisions", decisions: 2 } as UpdateItem;
const issue = { ...pr, kind: "needs-human" } as UpdateItem;

describe("prepareReply and runReply", () => {
  it("reads back and comments on a PR or an issue", async () => {
    const { gh, calls } = fakeGh();
    const p = await prepareReply({ kind: "reply", words: "looks good" }, pr, {
      gh,
    });
    expect(p).toMatchObject({
      ok: true,
      say: "Reply on radar PR 5: looks good. Send?",
    });
    expect(calls).toEqual([]);
    if (!p.ok) return;
    expect(await runReply(p.action, { gh })).toEqual({ say: "Sent." });
    const i = await prepareReply({ kind: "reply", words: "hi" }, issue, { gh });
    if (i.ok) await runReply(i.action, { gh });
    expect(calls).toEqual([
      ["pr", "comment", "5", "--repo", "me/radar", "--body", "looks good"],
      ["issue", "comment", "5", "--repo", "me/radar", "--body", "hi"],
    ]);
  });

  it("posts /revise on a PR only", async () => {
    const { gh, calls } = fakeGh();
    const p = await prepareReply({ kind: "revise", words: "rename it" }, pr, {
      gh,
    });
    expect(p).toMatchObject({
      ok: true,
      say: "Revise on radar PR 5: rename it. Send?",
    });
    if (p.ok) await runReply(p.action, { gh });
    expect(calls).toEqual([
      [
        "pr",
        "comment",
        "5",
        "--repo",
        "me/radar",
        "--body",
        "/revise rename it",
      ],
    ]);
    expect(
      (await prepareReply({ kind: "revise", words: "x" }, issue, { gh })).ok,
    ).toBe(false);
  });

  it("ticks only the chosen option of the open question", async () => {
    const { gh, calls } = fakeGh();
    const p = await prepareReply({ kind: "option", option: "B" }, plan, { gh });
    expect(p).toMatchObject({
      ok: true,
      say: "Pick option B for 'Which colour?' on radar PR 5. Send?",
    });
    if (!p.ok) throw new Error("not ok");
    await runReply(p.action, { gh });
    const edit = calls.at(-1) ?? [];
    expect(edit.slice(0, 5)).toEqual(["pr", "edit", "5", "--repo", "me/radar"]);
    const after = edit[6] ?? "";
    const was = body.split("\n");
    const now = after.split("\n");
    const changed = now.flatMap((l, i) => (l === was[i] ? [] : [[was[i], l]]));
    expect(now).toHaveLength(was.length);
    expect(changed).toEqual([["- [ ] Blue: cool", "- [x] Blue: cool"]]);
  });

  it("moves on to the next question once one is ticked, and refuses a missing option", async () => {
    const ticked = body.replace("- [ ] Orange", "- [x] Orange");
    const { gh } = fakeGh(ticked);
    const p = await prepareReply({ kind: "option", option: "2" }, plan, { gh });
    expect(p).toMatchObject({
      ok: true,
      say: expect.stringContaining("'Where?'"),
    });
    expect(
      (await prepareReply({ kind: "option", option: "C" }, plan, { gh })).ok,
    ).toBe(false);
    expect(
      (await prepareReply({ kind: "option", option: "A" }, pr, { gh })).ok,
    ).toBe(false);
  });

  it("unblocks a needs-human issue: the words, then ready", async () => {
    const { gh, calls } = fakeGh();
    const p = await prepareReply(
      { kind: "unblock", words: "use Postgres" },
      issue,
      { gh },
    );
    expect(p).toMatchObject({
      ok: true,
      say: "Unblock radar issue 5: use Postgres. Send?",
    });
    if (p.ok) await runReply(p.action, { gh });
    expect(calls).toEqual([
      ["issue", "comment", "5", "--repo", "me/radar", "--body", "use Postgres"],
      [
        "issue",
        "edit",
        "5",
        "--repo",
        "me/radar",
        "--add-label",
        "ready",
        "--remove-label",
        "needs-human",
      ],
    ]);
    expect(
      (await prepareReply({ kind: "unblock", words: "x" }, pr, { gh })).ok,
    ).toBe(false);
  });

  it("approves a PR", async () => {
    const { gh, calls } = fakeGh();
    const p = await prepareReply({ kind: "approve" }, pr, { gh });
    expect(p).toMatchObject({
      ok: true,
      say: "Approve radar PR 5, 'Add x'. Send?",
    });
    if (p.ok) await runReply(p.action, { gh });
    expect(calls).toEqual([
      ["pr", "review", "5", "--repo", "me/radar", "--approve"],
    ]);
  });

  it("writes nothing when preparing, and never merges, closes or deletes", async () => {
    const { gh, calls } = fakeGh();
    for (const r of [
      { kind: "reply", words: "a" },
      { kind: "approve" },
      { kind: "option", option: "A" },
    ] as const) {
      await prepareReply(r, plan, { gh });
    }
    expect(calls.every((c) => c[1] === "view")).toBe(true);
    expect(
      isReplyAction({ kind: "merge", repo: "a/b", number: 1, isPr: true }),
    ).toBe(false);
    expect(
      isReplyAction({ kind: "approve", repo: "--repo", number: 1, isPr: true }),
    ).toBe(false);
  });
});

describe("tellMore", () => {
  it("returns the summary from the drafting client", async () => {
    expect(await tellMore(pr, async () => " It adds x. ")).toEqual({
      say: "It adds x.",
    });
    expect((await tellMore(pr, undefined)).say).toMatch(/can't/);
  });
});
