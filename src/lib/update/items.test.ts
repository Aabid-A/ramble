import { describe, expect, it } from "vitest";

import { openDecisions, repoItems } from "./items";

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

describe("repoItems", () => {
  it("doesn't call an agent PR waiting while its branch's issue is still in progress", () => {
    const items = repoItems(
      { repoName: "radar", fullName: "Aabid-A/radar" },
      {
        viewer: "Aabid-A",
        defaultBranch: null,
        openIssues: [
          { number: 20, title: "Gather", url: "", labels: ["in-progress"] },
        ],
        openPullRequests: [
          {
            number: 41,
            title: "Gather",
            url: "",
            draft: false,
            branch: "agent/20-gather",
            body: "",
            changesRequested: false,
            reviewers: [],
            closingIssues: [],
          },
        ],
        mergedPullRequests: [],
        closedIssues: [],
      },
      new Date(0),
    );
    expect(items).toMatchObject([{ kind: "in-progress", number: 20 }]);
  });
});
