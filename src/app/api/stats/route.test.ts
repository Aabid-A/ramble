import { describe, expect, it, vi } from "vitest";

const { stats, last, readSettings } = vi.hoisted(() => ({
  stats: vi.fn(),
  last: vi.fn(),
  readSettings: vi.fn(),
}));
vi.mock("@/lib/store", () => ({ store: { readSettings } }));
vi.mock("@/lib/history", () => ({ history: { stats, last } }));

import { GET } from "./route";
import { GET as GET_LAST } from "./last/route";

describe("stats routes", () => {
  it("returns the goal numbers", async () => {
    stats.mockResolvedValue({ rambles: 2 });
    expect(await (await GET()).json()).toEqual({ rambles: 2 });
  });
  it("returns the last ramble, or null, and whether history is on", async () => {
    last.mockResolvedValue(null);
    readSettings.mockResolvedValue({ historyOn: false });
    expect(await (await GET_LAST()).json()).toEqual({
      ramble: null,
      historyOn: false,
    });
  });
});
