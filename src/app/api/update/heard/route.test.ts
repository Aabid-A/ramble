import { beforeEach, describe, expect, it, vi } from "vitest";

import { StoreError } from "@/lib/store";

const { markHeard } = vi.hoisted(() => ({ markHeard: vi.fn() }));
vi.mock("@/lib/update", () => ({ markHeard }));

import { POST } from "./route";

const post = (body: string) =>
  new Request("http://localhost/api/update/heard", { method: "POST", body });

beforeEach(() => {
  markHeard.mockReset();
});

describe("POST /api/update/heard", () => {
  it("saves the update's until time", async () => {
    const until = "2026-12-19T10:00:00.000Z";
    const res = await POST(post(JSON.stringify({ through: until })));
    expect(res.status).toBe(204);
    expect(markHeard).toHaveBeenCalledWith(new Date(until));
  });

  it("refuses a missing, bad or future time and saves nothing", async () => {
    const future = new Date(Date.now() + 10 * 60_000).toISOString();
    for (const body of [
      "",
      "{}",
      JSON.stringify({ through: "soon" }),
      JSON.stringify({ through: future }),
    ]) {
      expect((await POST(post(body))).status).toBe(400);
    }
    expect(markHeard).not.toHaveBeenCalled();
  });

  it("names a broken settings file", async () => {
    markHeard.mockRejectedValue(new StoreError("Fix settings.json."));
    const res = await POST(
      post(JSON.stringify({ through: "2026-12-19T10:00:00.000Z" })),
    );
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      error: "Fix settings.json.",
      kind: "store",
    });
  });
});
