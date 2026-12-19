// One GraphQL query per watched repo, parsed at the edge into a typed shape.
import { GhError, ghMessages, type Gh } from "@/lib/repos/gh";
import { isRecord } from "@/lib/store";

// The 50s are ceilings far above one repo's day; the update is a catch-up, not an archive.
const QUERY = `query ($owner: String!, $name: String!, $since: DateTime!) {
  viewer { login }
  repository(owner: $owner, name: $name) {
    defaultBranchRef { name target { ... on Commit { statusCheckRollup { state } } } }
    openPullRequests: pullRequests(states: OPEN, first: 50, orderBy: { field: CREATED_AT, direction: ASC }) {
      nodes {
        number title url isDraft headRefName body reviewDecision
        reviewRequests(first: 10) { nodes { requestedReviewer { ... on User { login } } } }
        closingIssuesReferences(first: 5) { nodes { number labels(first: 20) { nodes { name } } } }
      }
    }
    openIssues: issues(states: OPEN, labels: ["needs-human", "in-progress"], first: 50, orderBy: { field: CREATED_AT, direction: ASC }) {
      nodes { number title url labels(first: 20) { nodes { name } } }
    }
    mergedPullRequests: pullRequests(states: MERGED, first: 50, orderBy: { field: UPDATED_AT, direction: DESC }) {
      nodes { number title url mergedAt closingIssuesReferences(first: 5) { nodes { number } } }
    }
    closedIssues: issues(states: CLOSED, first: 50, filterBy: { since: $since }, orderBy: { field: UPDATED_AT, direction: DESC }) {
      nodes { number title url closedAt }
    }
  }
}`;

type Link = { number: number; title: string; url: string };

export type OpenPullRequest = Link & {
  draft: boolean;
  branch: string;
  body: string;
  changesRequested: boolean;
  /** Logins of the people asked to review. */
  reviewers: string[];
  closingIssues: { number: number; labels: string[] }[];
};

export type RepoActivity = {
  /** The `gh` login: the owner. */
  viewer: string;
  /** The default branch and whether its latest commit's checks failed. */
  defaultBranch: { name: string; failing: boolean } | null;
  openPullRequests: OpenPullRequest[];
  /** Open issues labelled `needs-human` or `in-progress`. */
  openIssues: (Link & { labels: string[] })[];
  /** Newest first; may reach back before the update's start. */
  mergedPullRequests: (Link & { mergedAt: string; closes: number[] })[];
  closedIssues: (Link & { closedAt: string })[];
};

function unexpected(what: string): GhError {
  return new GhError("failed", ghMessages.failed, { cause: new Error(what) });
}

function nodes(connection: unknown): unknown[] {
  return isRecord(connection) && Array.isArray(connection.nodes)
    ? connection.nodes
    : [];
}

function link(node: Record<string, unknown>): Link | null {
  const { number, title, url } = node;
  if (typeof number !== "number" || typeof title !== "string") return null;
  return { number, title, url: typeof url === "string" ? url : "" };
}

function labelNames(node: Record<string, unknown>): string[] {
  return nodes(node.labels).flatMap((label) =>
    isRecord(label) && typeof label.name === "string" ? [label.name] : [],
  );
}

function issueNumbers(connection: unknown): number[] {
  return nodes(connection).flatMap((issue) =>
    isRecord(issue) && typeof issue.number === "number" ? [issue.number] : [],
  );
}

function parseOpenPullRequest(node: unknown): OpenPullRequest | null {
  if (!isRecord(node)) return null;
  const base = link(node);
  if (!base) return null;
  return {
    ...base,
    draft: node.isDraft === true,
    branch: typeof node.headRefName === "string" ? node.headRefName : "",
    body: typeof node.body === "string" ? node.body : "",
    changesRequested: node.reviewDecision === "CHANGES_REQUESTED",
    reviewers: nodes(node.reviewRequests).flatMap((request) =>
      isRecord(request) &&
      isRecord(request.requestedReviewer) &&
      typeof request.requestedReviewer.login === "string"
        ? [request.requestedReviewer.login]
        : [],
    ),
    closingIssues: nodes(node.closingIssuesReferences).flatMap((issue) =>
      isRecord(issue) && typeof issue.number === "number"
        ? [{ number: issue.number, labels: labelNames(issue) }]
        : [],
    ),
  };
}

function parseDefaultBranch(ref: unknown): RepoActivity["defaultBranch"] {
  if (!isRecord(ref) || typeof ref.name !== "string") return null;
  const rollup =
    isRecord(ref.target) && isRecord(ref.target.statusCheckRollup)
      ? ref.target.statusCheckRollup.state
      : null;
  return {
    name: ref.name,
    failing: rollup === "FAILURE" || rollup === "ERROR",
  };
}

/** Parses the answer to the update query for one repo. */
export function parseRepoActivity(output: string): RepoActivity {
  let raw: unknown;
  try {
    raw = JSON.parse(output);
  } catch {
    throw unexpected("update query: not JSON");
  }
  const data = isRecord(raw) ? raw.data : null;
  if (!isRecord(data) || !isRecord(data.repository)) {
    throw unexpected("update query: no repository");
  }
  const repo = data.repository;
  const viewer =
    isRecord(data.viewer) && typeof data.viewer.login === "string"
      ? data.viewer.login
      : "";
  return {
    viewer,
    defaultBranch: parseDefaultBranch(repo.defaultBranchRef),
    openPullRequests: nodes(repo.openPullRequests).flatMap(
      (node) => parseOpenPullRequest(node) ?? [],
    ),
    openIssues: nodes(repo.openIssues).flatMap((node) => {
      const base = isRecord(node) ? link(node) : null;
      return base && isRecord(node)
        ? [{ ...base, labels: labelNames(node) }]
        : [];
    }),
    mergedPullRequests: nodes(repo.mergedPullRequests).flatMap((node) => {
      const base = isRecord(node) ? link(node) : null;
      return base && isRecord(node) && typeof node.mergedAt === "string"
        ? [
            {
              ...base,
              mergedAt: node.mergedAt,
              closes: issueNumbers(node.closingIssuesReferences),
            },
          ]
        : [];
    }),
    closedIssues: nodes(repo.closedIssues).flatMap((node) => {
      const base = isRecord(node) ? link(node) : null;
      return base && isRecord(node) && typeof node.closedAt === "string"
        ? [{ ...base, closedAt: node.closedAt }]
        : [];
    }),
  };
}

/** Asks GitHub for one repo's activity since `since`. */
export async function fetchRepoActivity(
  gh: Gh,
  repo: { owner: string; name: string },
  since: Date,
): Promise<RepoActivity> {
  const output = await gh([
    "api",
    "graphql",
    "-f",
    `query=${QUERY}`,
    "-f",
    `owner=${repo.owner}`,
    "-f",
    `name=${repo.name}`,
    "-f",
    `since=${since.toISOString()}`,
  ]);
  return parseRepoActivity(output);
}
