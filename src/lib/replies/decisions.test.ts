import { describe, expect, it } from "vitest";

import { openQuestion, tickOption } from "./decisions";

describe("decisions", () => {
  it("handles loose boxes and unknown options", () => {
    const body = "## Decisions for you\n- [ ] A\n- [ ] B\n";
    expect(openQuestion(body)?.options).toEqual(["A", "B"]);
    expect(tickOption(body, "A")).toBe(
      "## Decisions for you\n- [x] A\n- [ ] B\n",
    );
    expect(tickOption(body, "C")).toBeNull();
    expect(tickOption("no section", "A")).toBeNull();
  });
});
