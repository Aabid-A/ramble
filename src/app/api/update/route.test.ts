import { beforeEach, describe, expect, it, vi } from "vitest";

import { GhError, ghMessages } from "@/lib/repos/gh";
import { StoreError } from "@/lib/store";

const { gatherUpdate } = vi.hoisted(() => ({ gatherUpdate: vi.fn() }));
vi.mock("@/lib/update", () => ({ gatherUpdate }));

import { GET } from "./route";

beforeEach(() => {
  gatherUpdate.mockReset();
});

describe("GET /api/update", () => {
  it("returns the items and sentences", async () => {
    const update = {
      since: "2026-12-18T07:40:00.000Z",
      until: "2026-12-19T10:00:00.000Z",
      countLine: "Nothing new since 07:40 yesterday.",
      sentences: ["Nothing new since 07:40 yesterday."],
      short: false,
      items: [],
      unchecked: [],
    };
    gatherUpdate.mockResolvedValue(update);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(update);
  });

  it("returns gh's plain message when gh is signed out", async () => {
    gatherUpdate.mockRejectedValue(
      new GhError("signed-out", ghMessages.signedOut),
    );
    const res = await GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      error: ghMessages.signedOut,
      kind: "signed-out",
    });
  });

  it("names a broken settings file", async () => {
    gatherUpdate.mockRejectedValue(new StoreError("Fix settings.json."));
    const res = await GET();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      error: "Fix settings.json.",
      kind: "store",
    });
  });
});
