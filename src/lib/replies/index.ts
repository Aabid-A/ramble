// Answers for update items: each is read back first, then runs only once the owner says yes.
// No merge, close or delete exists here (PRODUCT.md non-goals).
import type { UpdateItem } from "@/lib/update/items";
import { runGh, type Gh } from "@/lib/repos/gh";

import { openQuestion, tickOption } from "./decisions";

/** What the owner asked for, by the update item it targets. */
export type ReplyRequest =
  | { kind: "reply" | "revise" | "unblock"; words: string }
  | { kind: "option"; option: string }
  | { kind: "approve" };

/** A confirmed-able write: sent back with a yes to run it. */
export type ReplyAction = {
  kind: "reply" | "revise" | "unblock" | "option" | "approve";
  repo: string;
  number: number;
  /** Only the PR kinds can be revised, ticked or approved. */
  isPr: boolean;
  words?: string;
  option?: string;
};

export type Prepared =
  { ok: true; action: ReplyAction; say: string } | { ok: false; say: string };

type Deps = { gh?: Gh };

const PR_KINDS = new Set<string>(["review", "decisions", "agent-pr"]);
const ISSUE_KINDS = new Set<string>(["needs-human", "in-progress"]);

const refused = (say: string): Prepared => ({ ok: false, say });

/** Checks the request against the item and returns the read-back to speak. */
export async function prepareReply(
  request: ReplyRequest,
  item: UpdateItem,
  deps: Deps = {},
): Promise<Prepared> {
  if (
    !("number" in item) ||
    !(PR_KINDS.has(item.kind) || ISSUE_KINDS.has(item.kind))
  ) {
    return refused("That item can't be answered here.");
  }
  const isPr = PR_KINDS.has(item.kind);
  const where = `${item.repoName} ${isPr ? "PR" : "issue"} ${item.number}`;
  const base = { repo: item.fullName, number: item.number, isPr };

  switch (request.kind) {
    case "reply":
    case "revise":
    case "unblock": {
      const words = request.words.trim();
      if (words === "") return refused("I didn't hear what to say.");
      if (request.kind === "revise" && !isPr) {
        return refused("Revise works on a PR. Say reply instead.");
      }
      if (request.kind === "unblock" && item.kind !== "needs-human") {
        return refused("That issue isn't waiting for you.");
      }
      const verb = {
        reply: "Reply on",
        revise: "Revise on",
        unblock: "Unblock",
      }[request.kind];
      return {
        ok: true,
        action: { ...base, kind: request.kind, words },
        say: `${verb} ${where}: ${words}. Send?`,
      };
    }
    case "approve":
      if (!isPr) return refused("Approve works on a PR.");
      return {
        ok: true,
        action: { ...base, kind: "approve" },
        say: `Approve ${where}, '${item.title}'. Send?`,
      };
    case "option": {
      if (item.kind !== "decisions") {
        return refused("That item has no decisions.");
      }
      const body = await prBody(deps.gh ?? runGh, item.fullName, item.number);
      const open = openQuestion(body);
      const option = request.option.toUpperCase();
      if (!open) return refused("No decision is open on that PR.");
      if (tickOption(body, option) === null) {
        return refused(`There is no option ${option} on that question.`);
      }
      return {
        ok: true,
        action: { ...base, kind: "option", option },
        say: `Pick option ${option} for '${open.question}' on ${where}. Send?`,
      };
    }
  }
}

async function prBody(gh: Gh, repo: string, number: number): Promise<string> {
  const out = await gh([
    "pr",
    "view",
    String(number),
    "--repo",
    repo,
    "--json",
    "body",
    "--jq",
    ".body",
  ]);
  // `--jq` ends its output with a newline that is not part of the body.
  return out.replace(/\n$/, "");
}

/** Runs a confirmed action. Call only after the owner said yes. */
export async function runReply(
  action: ReplyAction,
  deps: Deps = {},
): Promise<{ say: string }> {
  const gh = deps.gh ?? runGh;
  const n = String(action.number);
  const target = [action.isPr ? "pr" : "issue"] as const;
  const repo = ["--repo", action.repo];

  switch (action.kind) {
    case "reply":
      await gh([
        ...target,
        "comment",
        n,
        ...repo,
        "--body",
        action.words ?? "",
      ]);
      break;
    case "revise":
      await gh([
        "pr",
        "comment",
        n,
        ...repo,
        "--body",
        `/revise ${action.words ?? ""}`,
      ]);
      break;
    case "unblock":
      await gh(["issue", "comment", n, ...repo, "--body", action.words ?? ""]);
      await gh([
        "issue",
        "edit",
        n,
        ...repo,
        "--add-label",
        "ready",
        "--remove-label",
        "needs-human",
      ]);
      break;
    case "approve":
      await gh(["pr", "review", n, ...repo, "--approve"]);
      break;
    case "option": {
      // Read again: the body may have changed since the read-back.
      const body = await prBody(gh, action.repo, action.number);
      const ticked = tickOption(body, action.option ?? "");
      if (ticked === null) {
        return { say: "That decision changed, so nothing was sent." };
      }
      await gh(["pr", "edit", n, ...repo, "--body", ticked]);
      break;
    }
  }
  return { say: "Sent." };
}

/** Writes the short spoken summary of one item; the drafting client (#24) fills this in. */
export type Summarise = (prompt: string) => Promise<string>;

export async function tellMore(
  item: UpdateItem,
  summarise: Summarise | undefined,
): Promise<{ say: string }> {
  if (!summarise) return { say: "I can't summarise yet." };
  const details = JSON.stringify(item);
  const say = await summarise(
    `Summarise this GitHub item for the owner in at most two short spoken sentences: ${details}`,
  );
  return { say: say.trim() };
}

const kinds = new Set(["reply", "revise", "unblock", "option", "approve"]);

/** True for an action shaped like one `prepareReply` returns; the route checks it before running anything. */
export function isReplyAction(value: unknown): value is ReplyAction {
  if (typeof value !== "object" || value === null) return false;
  const a = value as Record<string, unknown>;
  return (
    typeof a.kind === "string" &&
    kinds.has(a.kind) &&
    typeof a.repo === "string" &&
    /^[\w.-]+\/[\w.-]+$/.test(a.repo) &&
    Number.isInteger(a.number) &&
    (a.number as number) > 0 &&
    typeof a.isPr === "boolean" &&
    (a.words === undefined || typeof a.words === "string") &&
    (a.option === undefined || typeof a.option === "string")
  );
}
