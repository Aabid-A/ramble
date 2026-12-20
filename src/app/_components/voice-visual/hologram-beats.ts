// The stage hologram's timeline: each streamed stage becomes one or more beats,
// and each beat changes what the hologram shows. Pure, so it is tested without a
// page; useHologram plays the beats. The animation follows the real stages and
// never holds them up: when the stages run ahead, beats play faster, and once
// drafting has returned the hologram skips to its last beats.
import type { CleaningEvent } from "@/lib/pipeline/clean";
import type { IssueMatch } from "@/lib/pipeline/match-issues";
import type { RepoMatch, RepoMatchingEvent } from "@/lib/pipeline/match-repos";
import type { RambleEvent } from "@/lib/rambles";

export type HoloWord = {
  text: string;
  /** Dropped by cleaning: a filler, stutter or repeat. */
  gone: boolean;
  /** What a vocabulary correction made of it. */
  meant: string | null;
};

export type HoloSegment = {
  text: string;
  /** Words the repo matching counted as evidence: they light up. */
  lit: string[];
  /** Top three repos with scores, shown as bars once scored. */
  top: { repo: string; score: number }[];
  scored: boolean;
  repo: string | null;
  /** `#12`: the open issue the segment snapped to. */
  issue: string | null;
};

export type HoloCard = {
  repo: string | null;
  title: string;
  segments: number[];
};

export type Holo = {
  /** 1 to 7: the stage on show, of the seven in the stage panel. */
  step: number;
  label: string;
  words: HoloWord[];
  segments: HoloSegment[];
  cards: HoloCard[];
  /** Done: the hologram fades and the ring takes its shape again. */
  settling: boolean;
};

export type Beat = (holo: Holo) => Holo;

export const emptyHolo: Holo = {
  step: 0,
  label: "",
  words: [],
  segments: [],
  cards: [],
  settling: false,
};

const bare = (word: string) =>
  word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** The words in `text` that are evidence; matched without punctuation or case. */
export function litWords(text: string, lit: string[]): boolean[] {
  const keys = new Set(lit.flatMap((l) => l.split(/\s+/)).map(bare));
  return text.split(/\s+/).map((w) => keys.has(bare(w)) && bare(w) !== "");
}

/** The beats one streamed event adds, in order. */
export function beatsFor(event: RambleEvent): Beat[] {
  switch (event.type) {
    case "transcription":
      return [
        (h) => ({
          ...h,
          step: 1,
          label: "Tokens",
          words: event.text
            .split(/\s+/)
            .filter(Boolean)
            .map((text) => ({ text, gone: false, meant: null })),
        }),
      ];
    case "stage":
      return stageBeats(event.stage, event.output, event.events);
    case "drafting":
      return [
        (h) => ({
          ...h,
          step: 6,
          label: "Drafting",
          cards: event.drafts.map((d) => ({
            repo: d.repo,
            title: d.title,
            segments: d.segmentIds,
          })),
        }),
      ];
    case "say":
      return [(h) => ({ ...h, step: 7, label: "Read back", settling: true })];
    default:
      return [];
  }
}

function stageBeats(stage: string, output: unknown, events: unknown[]): Beat[] {
  if (stage === "cleaning") {
    const cleaning = events as CleaningEvent[];
    return [
      (h) => ({
        ...h,
        step: 2,
        label: "Cleaning",
        words: h.words.map((w, i) => {
          const hits = cleaning.filter((e) => e.word === i);
          const corrected = hits.find((e) => e.type === "corrected");
          return {
            ...w,
            gone: hits.some((e) => e.type === "removed"),
            meant: corrected?.type === "corrected" ? corrected.meant : null,
          };
        }),
      }),
    ];
  }
  if (stage === "splitting" && Array.isArray(output)) {
    const parts = output as string[];
    return [
      (h) => ({
        ...h,
        step: 3,
        label: "Splitting",
        segments: parts.map((text) => ({
          text,
          lit: [],
          top: [],
          scored: false,
          repo: null,
          issue: null,
        })),
      }),
    ];
  }
  if (stage === "repo-matching" && Array.isArray(output)) {
    const matches = output as RepoMatch[];
    const evidence = (events as RepoMatchingEvent[]).flatMap((e) =>
      e.type === "evidence" ? [e] : [],
    );
    const leading = (i: number) => matches[i]?.top[0]?.repo;
    return [
      // the repo names and key words light up
      (h) => ({
        ...h,
        step: 4,
        label: "Matching repos",
        segments: h.segments.map((s, i) => ({
          ...s,
          lit: evidence
            .filter((e) => e.segment === i && e.repo === leading(i))
            .map((e) => e.evidence.heard),
        })),
      }),
      // then each segment's top three, as score bars
      (h) => ({
        ...h,
        segments: h.segments.map((s, i) => ({
          ...s,
          scored: true,
          top: (matches[i]?.top ?? []).map((t) => ({
            repo: t.repo,
            score: t.score,
          })),
          repo: matches[i]?.repo ?? null,
        })),
      }),
    ];
  }
  if (stage === "issue-matching" && Array.isArray(output)) {
    const matches = output as IssueMatch[];
    return [
      (h) => ({
        ...h,
        step: 5,
        label: "Matching issues",
        segments: h.segments.map((s, i) => {
          const issue = matches[i]?.issue;
          return { ...s, issue: issue ? `#${issue.number}` : null };
        }),
      }),
    ];
  }
  return [];
}

/** How long a beat stays on screen, and the ring's settle after the last. */
export const BEAT_MS = 900;
export const FAST_MS = 240;
export const HOLD_MS = 1600;

/**
 * What to do with the beats waiting: play the next after `wait` ms, first
 * applying `skip` of them at once. Behind the stages, beats speed up; once
 * drafting has returned, only the last two still play.
 */
export function pace(
  queued: number,
  done: boolean,
): { skip: number; wait: number } {
  if (queued <= 0) return { skip: 0, wait: 0 };
  if (done) return { skip: Math.max(0, queued - 2), wait: FAST_MS };
  return { skip: 0, wait: Math.max(FAST_MS, BEAT_MS / queued) };
}
