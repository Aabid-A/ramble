import type { RambleRecord } from "./types";

export const windowDays = 30;

export type GoalNumber = {
  /** Percent for shares, seconds for times, tokens for tokens; null with no data. */
  value: number | null;
  target: number;
  /** Which side of the target is good. */
  better: "higher" | "lower";
  /** null with no data. */
  met: boolean | null;
  /** How many items the value comes from. */
  n: number;
};

export type Stats = {
  days: number;
  rambles: number;
  rightRepo: GoalNumber;
  rightDraft: GoalNumber;
  catchUp: GoalNumber;
  rambleToDrafts: GoalNumber;
  fewTokens: GoalNumber;
};

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[mid]!
    : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function goal(
  value: number | null,
  n: number,
  target: number,
  better: "higher" | "lower",
): GoalNumber {
  const met =
    value === null
      ? null
      : better === "higher"
        ? value >= target
        : value < target;
  return { value, target, better, met, n };
}

const share = (part: number, whole: number) =>
  whole === 0 ? null : (part / whole) * 100;

/** The five PRODUCT.md goal numbers over the rambles of the last 30 days. */
export function computeStats(records: RambleRecord[], now: Date): Stats {
  const since = now.getTime() - windowDays * 86_400_000;
  const recent = records.filter((r) => Date.parse(r.at) >= since);

  // Right repo counts segments of filed drafts; right when the model picked the repo and the owner left it.
  const filed = recent
    .flatMap((r) => r.drafts)
    .filter((d) => d.status === "filed");
  const segments = filed.reduce((sum, d) => sum + d.segments, 0);
  const right = filed
    .filter((d) => d.pickedRepo !== null && !d.repoChanged)
    .reduce((sum, d) => sum + d.segments, 0);

  // Right draft: of the drafts the owner settled (filed or dropped), those filed with no redo.
  const settled = recent
    .flatMap((r) => r.drafts)
    .filter((d) => d.status !== "pending");
  const clean = settled.filter((d) => d.status === "filed" && d.redos === 0);

  const catchUps = recent.flatMap((r) =>
    r.catchUpMs === null ? [] : [r.catchUpMs / 1000],
  );
  const toDrafts = recent.flatMap((r) =>
    r.drafting
      ? [
          (r.transcription.ms +
            r.stages.reduce((sum, s) => sum + s.ms, 0) +
            r.drafting.ms) /
            1000,
        ]
      : [],
  );
  const tokens = recent.flatMap((r) =>
    r.drafting ? [r.drafting.tokens.input + r.drafting.tokens.output] : [],
  );

  return {
    days: windowDays,
    rambles: recent.length,
    rightRepo: goal(share(right, segments), segments, 95, "higher"),
    rightDraft: goal(
      share(clean.length, settled.length),
      settled.length,
      85,
      "higher",
    ),
    catchUp: goal(median(catchUps), catchUps.length, 5, "lower"),
    rambleToDrafts: goal(median(toDrafts), toDrafts.length, 8, "lower"),
    fewTokens: goal(median(tokens), tokens.length, 1500, "lower"),
  };
}
