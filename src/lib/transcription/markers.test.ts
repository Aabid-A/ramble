import { describe, expect, it } from "vitest";

import { withoutMarkers } from "./markers";

describe("withoutMarkers", () => {
  it("takes out every marker, leaving nothing when that is all there was", () => {
    expect(withoutMarkers("[a] [b]")).toBe("");
    expect(withoutMarkers(" [BLANK_AUDIO] ")).toBe("");
  });

  it("keeps the words around a marker, trimmed", () => {
    expect(withoutMarkers("hi [BLANK_AUDIO]")).toBe("hi");
    expect(withoutMarkers("[_BEG_] hi there")).toBe("hi there");
  });

  it("leaves text with no marker as it was, trimmed", () => {
    expect(withoutMarkers(" hello, world ")).toBe("hello, world");
  });
});
