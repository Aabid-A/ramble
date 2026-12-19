import { describe, expect, it } from "vitest";

import { openDecisions } from "./items";

describe("openDecisions", () => {
  it("counts ### questions with no ticked box, inside the section only", () => {
    const body = [
      "## Decisions for you",
      "### 1. Which?",
      "- [ ] A (recommended)",
      "- [ ] B",
      "### 2. Where?",
      "- [x] Here",
      "- [ ] There",
      "## Assumptions",
      "- [ ] not a question",
    ].join("\n");
    expect(openDecisions(body)).toBe(1);
  });

  it("counts numbered questions when there are no ### headings", () => {
    const body =
      "## Decisions for you\nTick one.\n1. **First:**\n   - **A.** a\n2. **Second:**\n   - **A.** b\n";
    expect(openDecisions(body)).toBe(2);
  });

  it("treats loose boxes as one question", () => {
    expect(openDecisions("## Decisions for you\n- [ ] A\n- [ ] B")).toBe(1);
    expect(openDecisions("## Decisions for you\n- [x] A\n- [ ] B")).toBe(0);
  });

  it("is zero with no section", () => {
    expect(openDecisions("## Sketch\n- [ ] a")).toBe(0);
  });
});
