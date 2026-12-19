// Reads the model's JSON into drafts, rejecting anything the segments and
// repos it was given could not have produced.
import {
  maxDrafts,
  type Draft,
  type DraftSegment,
  type RepoInfo,
} from "./types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function strings(value: unknown): string[] | null {
  return Array.isArray(value) && value.every((v) => typeof v === "string")
    ? (value as string[])
    : null;
}

export class ParseError extends Error {}

export function parseDrafts(
  text: string,
  segments: DraftSegment[],
  repos: RepoInfo[],
): Draft[] {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    throw new ParseError("not JSON", { cause: error });
  }
  if (!isRecord(json) || !Array.isArray(json.drafts)) {
    throw new ParseError("no drafts list");
  }
  const known = new Set(repos.map((r) => r.fullName));
  const ids = new Set(segments.map((s) => s.id));
  const drafts = json.drafts.slice(0, maxDrafts).map((item): Draft => {
    if (!isRecord(item)) throw new ParseError("draft is not an object");
    const { repo, commentOnIssue, title, problem, wanted, limits } = item;
    const segmentIds = item.segmentIds;
    const unsure = strings(item.unsure);
    if (
      typeof title !== "string" ||
      typeof problem !== "string" ||
      typeof wanted !== "string" ||
      typeof limits !== "string" ||
      !unsure ||
      !Array.isArray(segmentIds) ||
      !segmentIds.every((id) => typeof id === "number" && ids.has(id))
    ) {
      throw new ParseError("draft has a wrong field");
    }
    if (repo !== null && (typeof repo !== "string" || !known.has(repo))) {
      throw new ParseError("draft names a repo that was not offered");
    }
    if (!unsure.every((name) => known.has(name))) {
      throw new ParseError("draft is unsure about a repo that was not offered");
    }
    if (repo === null && unsure.length === 0) {
      throw new ParseError("draft has no repo and no options");
    }
    if (commentOnIssue !== null) {
      // The issue belongs to the repo its segment was matched to, so a
      // comment must come from a merged segment and name that same repo.
      const owner = segments.find(
        (s) => s.issue?.number === commentOnIssue && segmentIds.includes(s.id),
      );
      if (typeof commentOnIssue !== "number" || !owner) {
        throw new ParseError("draft comments on an issue that was not offered");
      }
      if (owner.repo === null || repo !== owner.repo) {
        throw new ParseError("draft comments on an issue in another repo");
      }
    }
    return {
      repo,
      target:
        commentOnIssue === null
          ? { type: "new" }
          : { type: "comment", issue: commentOnIssue },
      title,
      problem,
      wanted,
      limits,
      segmentIds,
      unsure: repo === null ? unsure : [],
    };
  });
  if (drafts.length === 0) throw new ParseError("no drafts");
  return drafts;
}
