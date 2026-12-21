import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Settings } from "@/lib/store";

const { store } = vi.hoisted(() => ({
  store: { readSettings: vi.fn(), updateSettings: vi.fn() },
}));

vi.mock("@/lib/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store")>()),
  store,
}));

import { GET, POST } from "./route";

const settings = (micChoice: string | null): Settings => ({
  pins: [],
  mutes: [],
  focus: [],
  historyOn: true,
  lastUpdateHeard: null,
  micChoice,
});

const post = (body: string) =>
  POST(
    new Request("http://localhost/api/mic", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    }),
  );

/** The settings the last update wrote, from these. */
async function written(from: Settings): Promise<Settings> {
  const update = store.updateSettings.mock.calls.at(-1)?.[0] as (
    s: Settings,
  ) => Settings;
  return update(from);
}

beforeEach(() => {
  store.readSettings.mockReset();
  store.updateSettings.mockReset();
  store.updateSettings.mockResolvedValue(undefined);
});

describe("/api/mic", () => {
  it("returns the saved choice", async () => {
    store.readSettings.mockResolvedValue(settings("MacBook Pro Microphone"));
    const res = await GET();
    expect(await res.json()).toEqual({ choice: "MacBook Pro Microphone" });
  });

  it("saves a choice by label", async () => {
    const res = await post(JSON.stringify({ choice: "AirPods Pro" }));
    expect(res.status).toBe(204);
    expect((await written(settings(null))).micChoice).toBe("AirPods Pro");
  });

  it("saves an empty choice as automatic", async () => {
    const res = await post(JSON.stringify({ choice: "" }));
    expect(res.status).toBe(204);
    expect((await written(settings("AirPods Pro"))).micChoice).toBeNull();
  });

  it.each([
    ["not JSON", "mic please"],
    ["no choice", "{}"],
    ["a number", JSON.stringify({ choice: 3 })],
  ])("refuses %s with 400 and saves nothing", async (_, body) => {
    const res = await post(body);
    expect(res.status).toBe(400);
    expect(store.updateSettings).not.toHaveBeenCalled();
  });
});
