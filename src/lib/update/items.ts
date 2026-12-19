// Turns one repo's GitHub activity and Herdr's agents into update items.
import type { HerdrAgent } from "@/lib/herdr";

import type { OpenPullRequest, RepoActivity } from "./query";

export type UpdatePart = "needs-you" | "in-flight" | "done";

/** The repo an item belongs to. */
type ItemRepo = {
  /** The repo as spoken: its name. */
  repoName: string;
  /** `owner/name`, for answering the item later. */
  fullName: string;
};

type Linked = ItemRepo & { number: number; title: string; url: string };

export type UpdateItem =
  | (Linked & { kind: "review" })
  | (Linked & { kind: "needs-human" })
  | (Linked & { kind: "decisions"; decisions: number })
  | (ItemRepo & { kind: "ci-failing"; branch: string; url: string })
  | (ItemRepo & { kind: "herdr-blocked"; where: string })
  | (Linked & { kind: "in-progress" })
  | (Linked & { kind: "agent-pr" })
  | (ItemRepo & { kind: "herdr-working"; where: string })
  | (Linked & { kind: "merged" })
  | (Linked & { kind: "closed" });

type Kind = UpdateItem["kind"];

/** Each kind's part; within a part and a repo, items keep this order. */
const kindParts: Record<Kind, UpdatePart> = {
  "ci-failing": "needs-you",
  "herdr-blocked": "needs-you",
  decisions: "needs-you",
  review: "needs-you",
  "needs-human": "needs-you",
  "in-progress": "in-flight",
  "agent-pr": "in-flight",
  "herdr-working": "in-flight",
  merged: "done",
  closed: "done",
};

const kindOrder = Object.keys(kindParts);

export function partOf(item: UpdateItem): UpdatePart {
  return kindParts[item.kind];
}

/** By part, then by repo in the given order, then by kind. Stable within a kind. */
export function sortItems(items: UpdateItem[], repoOrder: string[]) {
  const partOrder: UpdatePart[] = ["needs-you", "in-flight", "done"];
  const rank = (item: UpdateItem) => [
    partOrder.indexOf(partOf(item)),
    repoOrder.indexOf(item.fullName),
    kindOrder.indexOf(item.kind),
  ];
  return items.toSorted((a, b) => {
    const [ra, rb] = [rank(a), rank(b)];
    return ra[0] - rb[0] || ra[1] - rb[1] || ra[2] - rb[2];
  });
}

/**
 * Questions under `## Decisions for you` with no ticked box. A question is a
 * `###` heading or a top-level numbered line; with neither, the section is one
 * question if it has boxes.
 */
export function openDecisions(body: string): number {
  const section =
    /^##\s+Decisions for you\s*$([\s\S]*?)(?=^##\s|(?![\s\S]))/im.exec(
      body,
    )?.[1] ?? "";
  const questionStart = /^(?:###\s|\d+\.\s)/;
  const questions: string[] = [];
  for (const line of section.split("\n")) {
    if (questionStart.test(line)) questions.push(line);
    else if (questions.length > 0) questions[questions.length - 1] += line;
  }
  if (questions.length === 0) {
    return /\[ \]/.test(section) && !/\[[xX]\]/.test(section) ? 1 : 0;
  }
  return questions.filter((question) => !/\[[xX]\]/.test(question)).length;
}

const isPlan = (pr: OpenPullRequest) =>
  /^plan\b/i.test(pr.title) || /^agent\/\d+-plan(?:-|$)/.test(pr.branch);

/** The issue an agent branch is for: `agent/23-clean-split` → 23. */
const branchIssue = (branch: string): number | null => {
  const match = /^agent\/(\d+)-/.exec(branch);
  return match ? Number(match[1]) : null;
};

/** Factory branches are `agent/…`; Claude Code sessions open `claude/…`. */
const isAgentPr = (pr: OpenPullRequest) =>
  /^(?:agent|claude)\//.test(pr.branch);

/**
 * A review asked of the owner, or an agent PR that is ready: not a draft, no
 * changes requested, and not closing an issue an agent is still on. Factory
 * PRs are opened under the owner's own login, so GitHub shows no review
 * request for them. Other PRs (dependency bumps, outside work) wait for the
 * owner only when they ask for the owner's review.
 */
function waitsForOwner(
  pr: OpenPullRequest,
  owner: string,
  inProgress: Set<number>,
): boolean {
  if (pr.reviewers.some((login) => login.toLowerCase() === owner.toLowerCase()))
    return true;
  return (
    isAgentPr(pr) &&
    !pr.draft &&
    !pr.changesRequested &&
    !forIssueInProgress(pr, inProgress)
  );
}

/** The PR's issues, from its `agent/<n>-…` branch and the issues it closes. */
const prIssues = (pr: OpenPullRequest): number[] => [
  ...new Set([
    ...[branchIssue(pr.branch)].filter((n) => n !== null),
    ...pr.closingIssues.map((issue) => issue.number),
  ]),
];

/** An agent is still on one of the PR's issues. */
const forIssueInProgress = (pr: OpenPullRequest, inProgress: Set<number>) =>
  prIssues(pr).some((n) => inProgress.has(n)) ||
  pr.closingIssues.some((issue) => issue.labels.includes("in-progress"));

/** One repo's items, everything since `since`. */
export function repoItems(
  repo: ItemRepo,
  activity: RepoActivity,
  since: Date,
): UpdateItem[] {
  const items: UpdateItem[] = [];
  const { defaultBranch } = activity;
  if (defaultBranch?.failing) {
    items.push({
      ...repo,
      kind: "ci-failing",
      branch: defaultBranch.name,
      url: `https://github.com/${repo.fullName}/commits/${defaultBranch.name}`,
    });
  }

  const inProgress = new Set<number>();
  for (const issue of activity.openIssues) {
    const linked = {
      ...repo,
      number: issue.number,
      title: issue.title,
      url: issue.url,
    };
    if (issue.labels.includes("needs-human")) {
      items.push({ ...linked, kind: "needs-human" });
    } else if (issue.labels.includes("in-progress")) {
      inProgress.add(issue.number);
      items.push({ ...linked, kind: "in-progress" });
    }
  }

  for (const pr of activity.openPullRequests) {
    const linked = { ...repo, number: pr.number, title: pr.title, url: pr.url };
    // Open decisions are the owner's even on a draft or a plan being revised.
    const decisions = isPlan(pr) ? openDecisions(pr.body) : 0;
    if (decisions > 0) {
      items.push({ ...linked, kind: "decisions", decisions });
      continue;
    }
    if (waitsForOwner(pr, activity.viewer, inProgress)) {
      items.push({ ...linked, kind: "review" });
      continue;
    }
    // An agent PR for an issue already in flight is the same work: say it once.
    if (isAgentPr(pr) && !prIssues(pr).some((n) => inProgress.has(n))) {
      items.push({ ...linked, kind: "agent-pr" });
    }
  }

  const after = (time: string) => Date.parse(time) >= since.getTime();
  const merged = activity.mergedPullRequests.filter((pr) => after(pr.mergedAt));
  const closedByMerge = new Set(merged.flatMap((pr) => pr.closes));
  for (const pr of merged) {
    items.push({
      ...repo,
      kind: "merged",
      number: pr.number,
      title: pr.title,
      url: pr.url,
    });
  }
  for (const issue of activity.closedIssues) {
    // An issue a merged PR closed is that PR's news, not a second item.
    if (!after(issue.closedAt) || closedByMerge.has(issue.number)) continue;
    items.push({
      ...repo,
      kind: "closed",
      number: issue.number,
      title: issue.title,
      url: issue.url,
    });
  }
  return items;
}

/**
 * Herdr's agents as items: `blocked` and `error` need the owner, `working` is
 * in flight, `idle` and `done` are left out. A working agent whose label names
 * an issue or PR already in flight is that item; the same label is said once.
 */
export function herdrItems(
  agents: { agent: HerdrAgent; repo: ItemRepo }[],
  githubItems: UpdateItem[],
): UpdateItem[] {
  const items: UpdateItem[] = [];
  const said = new Set<string>();
  for (const { agent, repo } of agents) {
    if (agent.status === "idle" || agent.status === "done") continue;
    const kind = agent.status === "working" ? "herdr-working" : "herdr-blocked";
    const key = `${kind} ${repo.fullName} ${agent.where}`;
    if (said.has(key)) continue;
    said.add(key);
    if (kind === "herdr-working") {
      const named = [...agent.where.matchAll(/#(\d+)/g)].map((m) =>
        Number(m[1]),
      );
      const known = githubItems.some(
        (item) =>
          item.fullName === repo.fullName &&
          (item.kind === "in-progress" || item.kind === "agent-pr") &&
          named.includes(item.number),
      );
      if (known) continue;
    }
    items.push({ ...repo, kind, where: agent.where });
  }
  return items;
}
