// Finds the open question under "Decisions for you" in a PR body and ticks one option.

const boxLine = /^\s*(?:[-*]\s+)?\[( |x|X)\]/;
const questionStart = /^(?:###\s|\d+\.\s)/;

export type OpenQuestion = {
  /** The question as spoken: its heading without the number or markers. */
  question: string;
  /** Option labels in order, without the box. */
  options: string[];
};

type Found = OpenQuestion & { boxLines: number[] };

/** The first question in the section with boxes and none ticked, as line indexes into `lines`. */
function firstOpen(lines: string[]): Found | null {
  const start = lines.findIndex((l) => /^##\s+Decisions for you\s*$/i.test(l));
  if (start === -1) return null;
  let end = lines.findIndex((l, i) => i > start && /^##\s/.test(l));
  if (end === -1) end = lines.length;

  const groups: { heading: string; boxes: number[]; ticked: boolean }[] = [];
  for (let i = start + 1; i < end; i++) {
    const line = lines[i] ?? "";
    if (questionStart.test(line)) {
      groups.push({ heading: line, boxes: [], ticked: false });
    }
    const box = boxLine.exec(line);
    if (!box) continue;
    if (groups.length === 0) {
      groups.push({ heading: "Decisions for you", boxes: [], ticked: false });
    }
    const group = groups[groups.length - 1];
    if (!group) continue;
    group.boxes.push(i);
    if (box[1] !== " ") group.ticked = true;
  }

  const open = groups.find((g) => g.boxes.length > 0 && !g.ticked);
  if (!open) return null;
  return {
    question: open.heading
      .replace(/^(?:###\s*)?(?:\d+[.)]\s*)?/, "")
      .replace(/[*_`]/g, "")
      .trim(),
    options: open.boxes.map((i) =>
      (lines[i] ?? "").replace(boxLine, "").replace(/[*_`]/g, "").trim(),
    ),
    boxLines: open.boxes,
  };
}

/** `A`, `B`… or `1`, `2`… as a 0-based position, or null. */
function optionIndex(option: string): number | null {
  if (/^\d+$/.test(option)) return Number(option) - 1;
  if (/^[a-z]$/i.test(option)) return option.toUpperCase().charCodeAt(0) - 65;
  return null;
}

export function openQuestion(body: string): OpenQuestion | null {
  const found = firstOpen(body.split("\n"));
  return found && { question: found.question, options: found.options };
}

/**
 * The body with the chosen option of the first open question ticked and every
 * other line unchanged; null when no question is open or the option doesn't exist.
 */
export function tickOption(body: string, option: string): string | null {
  const lines = body.split("\n");
  const found = firstOpen(lines);
  const index = optionIndex(option);
  if (!found || index === null) return null;
  const at = found.boxLines[index];
  if (at === undefined) return null;
  lines[at] = (lines[at] ?? "").replace("[ ]", "[x]");
  return lines.join("\n");
}
