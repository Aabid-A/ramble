// What one drafting request holds: the cleaned segments, the repos the model
// may choose from with one line each, any matched issue's number and title,
// and short fixed instructions. Nothing else leaves the machine.
import {
  maxDrafts,
  type Draft,
  type DraftSegment,
  type ItemDetail,
  type RepoInfo,
} from "./types";

export const system = [
  "You turn a spoken ramble into GitHub issue drafts.",
  `Write at most ${maxDrafts} drafts. Merge segments about one idea into one draft and list their ids in segmentIds.`,
  "A segment with an issue is a comment on that issue; any other is a new issue.",
  "Use only the repos listed. If a segment names a repo, use it. If a segment lists close repos and the words do not settle it, set repo to null and list those repos in unsure.",
  "title: under 70 characters. problem: what is wrong or missing. wanted: the outcome the owner asked for. limits: constraints they stated, or an empty string. Do not invent anything the owner did not say.",
].join("\n");

export const draftSchema = {
  type: "object",
  properties: {
    drafts: {
      type: "array",
      items: {
        type: "object",
        properties: {
          repo: { type: ["string", "null"] },
          commentOnIssue: { type: ["integer", "null"] },
          title: { type: "string" },
          problem: { type: "string" },
          wanted: { type: "string" },
          limits: { type: "string" },
          segmentIds: { type: "array", items: { type: "integer" } },
          unsure: { type: "array", items: { type: "string" } },
        },
        required: [
          "repo",
          "commentOnIssue",
          "title",
          "problem",
          "wanted",
          "limits",
          "segmentIds",
          "unsure",
        ],
        additionalProperties: false,
      },
    },
  },
  required: ["drafts"],
  additionalProperties: false,
} as const;

/** The repos some segment is matched to or close to; no other repo is sent. */
function reposNamed(segments: DraftSegment[], repos: RepoInfo[]): RepoInfo[] {
  const named = new Set(segments.flatMap((s) => (s.repo ? [s.repo] : s.close)));
  return repos.filter((repo) => named.has(repo.fullName));
}

export function draftPrompt(
  segments: DraftSegment[],
  repos: RepoInfo[],
): string {
  const lines = ["Repos:"];
  for (const repo of reposNamed(segments, repos)) {
    lines.push(`- ${repo.fullName}: ${repo.description}`);
  }
  lines.push("", "Segments:");
  for (const s of segments) {
    const where = s.repo ? `repo ${s.repo}` : `close: ${s.close.join(", ")}`;
    const issue = s.issue
      ? `; issue #${s.issue.number} "${s.issue.title}"`
      : "";
    lines.push(`${s.id} [${where}${issue}] ${s.text}`);
  }
  return lines.join("\n");
}

export function redoPrompt(
  segments: DraftSegment[],
  repos: RepoInfo[],
  previous: Draft,
  words: string,
): string {
  const merged = segments.filter((s) => previous.segmentIds.includes(s.id));
  return [
    draftPrompt(merged.length > 0 ? merged : segments, repos),
    "",
    `Previous draft: ${previous.title}`,
    `Owner's correction: ${words}`,
    "Write the draft again as the only draft, following the correction.",
  ].join("\n");
}

export const explainSystem =
  "You explain one GitHub item to its owner in two or three short spoken sentences. Plain words, no markdown. Use only what is given.";

export function explainPrompt(item: ItemDetail): string {
  return [
    `Title: ${item.title}`,
    `Description: ${item.description}`,
    `Changes: ${item.diffSummary}`,
  ].join("\n");
}
