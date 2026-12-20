// Reads one stage's page from docs/learn/: its Mermaid diagram and a short
// explanation (the opening paragraphs before the first section).
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import type { StageSlug } from "./example";

export type Lesson = { diagram: string | null; explanation: string };

/** Pure: splits a docs/learn page into diagram and intro. */
export function parseLesson(markdown: string): Lesson {
  const diagram =
    /```mermaid\n([\s\S]*?)```/.exec(markdown)?.[1].trimEnd() ?? null;
  const intro = markdown
    .split("\n")
    .slice(1) // the title: the view has its own
    .join("\n")
    .split(/^## /m)[0]
    .replace(/```[\s\S]*?```/g, "")
    .replace(/`([^`]*)`/g, "$1")
    .trim();
  const paragraphs = intro
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s*\n\s*/g, " ").trim())
    .filter(Boolean);
  return { diagram, explanation: paragraphs.join("\n\n") };
}

export async function loadLesson(slug: StageSlug): Promise<Lesson> {
  "use cache";
  const file = join(process.cwd(), "docs", "learn", `${slug}.md`);
  return parseLesson(await readFile(file, "utf8"));
}
