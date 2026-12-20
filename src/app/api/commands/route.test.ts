import { beforeEach, describe, expect, it, vi } from "vitest";

const { store, repoCatalog } = vi.hoisted(() => ({
  store: { readSettings: vi.fn(), readVocabulary: vi.fn() },
  repoCatalog: { watched: vi.fn() },
}));

vi.mock("@/lib/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/store")>()),
  store,
}));
vi.mock("@/lib/repos", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/repos")>()),
  repoCatalog,
}));

import { POST } from "./route";

const post = (body: unknown) =>
  POST(
    new Request("http://localhost/api/commands", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  );

const items = (n: number) =>
  Array.from({ length: n }, () => ({ fullName: "me/radar" }));

beforeEach(() => {
  store.readSettings.mockResolvedValue({});
  store.readVocabulary.mockResolvedValue({ nicknames: [] });
  repoCatalog.watched.mockResolvedValue([{ owner: "me", name: "radar" }]);
});

describe("POST /api/commands", () => {
  it("refuses a body without text and items", async () => {
    const res = await post({ text: "next" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Send {text, items}." });
  });

  it("refuses more than 500 items and says so", async () => {
    const res = await post({ text: "next", items: items(501), current: 0 });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Send at most 500 items." });
  });

  it("takes 500 items", async () => {
    const res = await post({
      text: "revise: slower",
      items: items(500),
      current: 499,
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ index: 499 });
  });

  it("reads the playing item from current", async () => {
    const res = await post({
      text: "revise: slower",
      items: items(2),
      current: 1,
    });
    expect(await res.json()).toMatchObject({
      command: { kind: "revise", words: "slower" },
      index: 1,
    });
  });

  it.each([
    ["past the end", 2],
    ["negative", -1],
    ["not a whole number", 0.5],
    ["not a number", "0"],
    ["missing", undefined],
  ])("treats a current that is %s as nothing playing", async (_, current) => {
    const res = await post({
      text: "revise: slower",
      items: items(2),
      current,
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      command: expect.objectContaining({ kind: "revise" }),
      say: "Nothing is playing. Say a number.",
    });
  });
});
