// What the stage panel shows for one ramble, built from the events the ramble
// route streams. Pure, so it is tested without a page. Types are imported as
// types only, so no server module reaches the browser bundle.
import type { RambleEvent } from "@/lib/rambles";
import type { CleaningEvent } from "@/lib/pipeline/clean";
import type { IssueMatch } from "@/lib/pipeline/match-issues";
import type { RepoMatch } from "@/lib/pipeline/match-repos";

export const STAGES = [
  "transcription",
  "cleaning",
  "splitting",
  "repo matching",
  "issue matching",
  "drafting",
  "speech",
] as const;

export type StageName = (typeof STAGES)[number];

export type StageView = {
  name: StageName;
  input: string;
  output: string;
  /** Words in the stage's output; for drafting, the model's tokens in and out. */
  tokens: number;
  /** Milliseconds, or null where the stage isn't timed (speech). */
  ms: number | null;
  /** Vocabulary corrections the stage applied: cleaning only. */
  corrections: { heard: string; meant: string }[];
};

export type StagesState = {
  /** The transcription, kept so a word edited in the panel re-runs from cleaning. */
  transcription: string | null;
  audioId: string | null;
  views: StageView[];
};

export const emptyStages: StagesState = {
  transcription: null,
  audioId: null,
  views: [],
};

export const wordCount = (text: string) =>
  text.split(/\s+/).filter(Boolean).length;

const short = (repo: string) => repo.split("/").pop() ?? repo;
const score = (n: number) => n.toFixed(2);

const numbered = (lines: string[]) =>
  lines.map((line, i) => `${i + 1}. ${line}`).join("\n");

function outputOf(
  stage: string,
  output: unknown,
  segments: string[],
): { text: string; tokens: number } {
  if (stage === "splitting" && Array.isArray(output)) {
    const parts = output as string[];
    return {
      text: numbered(parts),
      tokens: parts.reduce((n, s) => n + wordCount(s), 0),
    };
  }
  if (stage === "repo-matching" && Array.isArray(output)) {
    const lines = (output as RepoMatch[]).map((m) => {
      const top = m.top
        .map((t) => `${short(t.repo)} ${score(t.score)}`)
        .join(" · ");
      return m.repo ? top : `close: ${top}`;
    });
    return { text: numbered(lines), tokens: wordCount(segments.join(" ")) };
  }
  if (stage === "issue-matching" && Array.isArray(output)) {
    const lines = (output as IssueMatch[]).map((m) =>
      m.issue
        ? `${short(m.issue.repo)} #${m.issue.number} ${m.issue.title}`
        : "new issue",
    );
    return { text: numbered(lines), tokens: wordCount(segments.join(" ")) };
  }
  const text = typeof output === "string" ? output : JSON.stringify(output);
  return { text, tokens: wordCount(text) };
}

const NAMES: Record<string, StageName> = {
  cleaning: "cleaning",
  splitting: "splitting",
  "repo-matching": "repo matching",
  "issue-matching": "issue matching",
};

function put(state: StagesState, view: StageView): StagesState {
  return {
    ...state,
    views: [...state.views.filter((v) => v.name !== view.name), view],
  };
}

const find = (state: StagesState, name: StageName) =>
  state.views.find((v) => v.name === name);

/** The segments, as splitting gave them, for the stages that work per segment. */
function segmentsOf(state: StagesState): string[] {
  const out = find(state, "splitting")?.output ?? "";
  return out ? out.split("\n").map((l) => l.replace(/^\d+\. /, "")) : [];
}

/** Folds one streamed event into what the panel shows. */
export function stagesWith(
  state: StagesState,
  event: RambleEvent,
): StagesState {
  switch (event.type) {
    case "transcription":
      return put(
        { transcription: event.text, audioId: event.audioId, views: [] },
        {
          name: "transcription",
          input: "Your recording",
          output: event.text,
          tokens: wordCount(event.text),
          ms: event.ms,
          corrections: [],
        },
      );
    case "stage": {
      const name = NAMES[event.stage];
      if (!name) return state;
      const index = STAGES.indexOf(name);
      const before = find(state, STAGES[index - 1]);
      const segments = segmentsOf(state);
      const { text, tokens } = outputOf(event.stage, event.output, segments);
      const corrections =
        name === "cleaning"
          ? (event.events as CleaningEvent[]).flatMap((e) =>
              e.type === "corrected"
                ? [{ heard: e.heard, meant: e.meant }]
                : [],
            )
          : [];
      return put(state, {
        name,
        input:
          name === "cleaning"
            ? (state.transcription ?? "")
            : (before?.output ?? ""),
        output: text,
        tokens,
        ms: event.ms,
        corrections,
      });
    }
    case "drafting":
      return put(state, {
        name: "drafting",
        input: find(state, "splitting")?.output ?? "",
        output:
          event.drafts.length === 0
            ? "No drafts"
            : numbered(
                event.drafts.map(
                  (d) => `${d.repo ? short(d.repo) : "unsure"}: ${d.title}`,
                ),
              ),
        tokens: event.tokens.input + event.tokens.output,
        ms: event.ms,
        corrections: [],
      });
    case "say":
      return put(state, {
        name: "speech",
        input: event.say,
        output: "Read back aloud",
        tokens: wordCount(event.say),
        ms: null,
        corrections: [],
      });
    default:
      return state;
  }
}
