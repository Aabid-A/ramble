import { describe, expect, it } from "vitest";

import { appName, tagline } from "./app-info";

describe("app info", () => {
  it("names the app and says what it is for", () => {
    expect(appName).toBe("Ramble");
    expect(tagline).toMatch(/by voice/);
  });
});
