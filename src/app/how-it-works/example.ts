// What "Your last ramble" shows for one stage, built from a history record. Pure,
// so it is tested without a page. Types come in as types only: no server module
// reaches the browser bundle. The sound-alike code is the pipeline's own function.
import type { RambleRecord } from "@/lib/history/types";
import type { IssueMatch } from "@/lib/pipeline/match-issues";
import type { RepoMatch } from "@/lib/pipeline/match-repos";
import { soundCode } from "@/lib/pipeline/text";

export const LEARN_STAGES = [
  { slug: "transcription", title: "Transcription" },
  { slug: "cleaning", title: "Cleaning" },
  { slug: "splitting", title: "Splitting" },
  { slug: "repo-matching", title: "Repo matching" },
  { slug: "issue-matching", title: "Issue matching" },
  { slug: "drafting", title: "Drafting" },
  { slug: "speech", title: "Speech" },
] as const;

export type StageSlug = (typeof LEARN_STAGES)[number]["slug"];

export const isStageSlug = (value: unknown): value is StageSlug =>
  LEARN_STAGES.some((s) => s.slug === value);

const KIND_LABEL: Record<string, string> = {
  name: "Repo name",
  nickname: "Your nickname",
  fuzzy: "Near spelling",
  sound: "Sound-alike",
  seed: "README or glossary word",
};

export type EvidenceRow = {
  /** The words heard. */
  heard: string;
  /** Their sound-alike code. */
  code: string;
  /** What they matched, and how. */
  matchedIn: string;
  /** The repo the evidence counts for, short name. */
  repo: string;
  weight: number;
};

export type SegmentExample = {
  text: string;
  rows: EvidenceRow[];
  /** The best repos, best first: the score is the sum of the evidence. */
  top: { repo: string; score: number }[];
  status: "clear" | "close";
};

export type Example =
  | { kind: "repo"; segments: SegmentExample[] }
  | { kind: "text"; input: string; output: string };

const short = (repo: string) => repo.split("/").pop() ?? repo;
const outputOf = (record: RambleRecord, stage: string): unknown =>
  record.stages.find((s) => s.stage === stage)?.output;
const asStrings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v) => typeof v === "string") : [];
const numbered = (lines: string[]) =>
  lines.length ? lines.map((l, i) => `${i + 1}. ${l}`).join("\n") : "—";

export function segmentsOf(record: RambleRecord): string[] {
  return asStrings(outputOf(record, "splitting"));
}

function repoExample(record: RambleRecord): Example {
  const matches = (outputOf(record, "repo-matching") ?? []) as RepoMatch[];
  const texts = segmentsOf(record);
  return {
    kind: "repo",
    segments: matches.map((m) => ({
      text: texts[m.segment] ?? texts[matches.indexOf(m)] ?? "",
      status: m.status,
      top: m.top.map((t) => ({ repo: short(t.repo), score: t.score })),
      rows: m.top.flatMap((t) =>
        t.evidence.map((e) => ({
          heard: e.heard,
          code: soundCode(e.heard),
          matchedIn: `${KIND_LABEL[e.kind] ?? e.kind}: ${e.matched}`,
          repo: short(t.repo),
          weight: e.weight,
        })),
      ),
    })),
  };
}

/** The worked example for one stage from one ramble. */
export function exampleFor(record: RambleRecord, stage: StageSlug): Example {
  const segments = segmentsOf(record);
  switch (stage) {
    case "transcription":
      return {
        kind: "text",
        input: "Your recording",
        output: record.transcription.text,
      };
    case "cleaning":
      return {
        kind: "text",
        input: record.transcription.text,
        output: String(outputOf(record, "cleaning") ?? ""),
      };
    case "splitting":
      return {
        kind: "text",
        input: String(outputOf(record, "cleaning") ?? ""),
        output: numbered(segments),
      };
    case "repo-matching":
      return repoExample(record);
    case "issue-matching": {
      const issues = (outputOf(record, "issue-matching") ?? []) as IssueMatch[];
      return {
        kind: "text",
        input: numbered(segments),
        output: numbered(
          issues.map((m) =>
            m.issue
              ? `${short(m.issue.repo)} #${m.issue.number} ${m.issue.title}`
              : "new issue",
          ),
        ),
      };
    }
    case "drafting":
    case "speech": {
      const drafts = numbered(
        record.drafts.map(
          (d) => `${d.repo ? short(d.repo) : "unsure"}: ${d.title}`,
        ),
      );
      return stage === "drafting"
        ? { kind: "text", input: numbered(segments), output: drafts }
        : { kind: "text", input: drafts, output: "Read back aloud" };
    }
  }
}

/** The sum for a repo in one segment, as the table's last row. */
export const scoreOf = (segment: SegmentExample, repo: string) =>
  segment.top.find((t) => t.repo === repo)?.score ?? 0;
