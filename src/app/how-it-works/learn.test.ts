import { describe, expect, it } from "vitest";

import { LEARN_STAGES } from "./example";
import { loadLesson, parseLesson } from "./learn";

describe("parseLesson", () => {
  it("takes the first diagram and the opening paragraphs", () => {
    const lesson = parseLesson(
      "# Title\n\nFirst line\nsecond line.\n\nSecond `para`.\n\n## Part\n\n```mermaid\nflowchart LR\n A --> B\n```\n",
    );
    expect(lesson.explanation).toBe("First line second line.\n\nSecond para.");
    expect(lesson.diagram).toBe("flowchart LR\n A --> B");
  });
});

describe("docs/learn", () => {
  it.each(LEARN_STAGES.map((s) => s.slug))("%s has a diagram", async (slug) => {
    const lesson = await loadLesson(slug);
    expect(lesson.diagram).toMatch(/^(flowchart|graph|sequenceDiagram)/);
    expect(lesson.explanation.length).toBeGreaterThan(40);
  });
});
