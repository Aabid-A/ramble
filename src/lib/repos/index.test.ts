import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { defaultSettings, defaultVocabulary } from "@/lib/store";

import { GhError, ghMessages, type Gh } from "./gh";
import { createRepoCatalog, seedVocabulary } from "./index";

// A real `gh repo list --visibility public --limit 4 --json name,owner,description,pushedAt,isArchived`
// run on 2026-12-19, public repos only.
const recorded = readFileSync(
  join(__dirname, "fixtures", "repo-list.json"),
  "utf8",
);

// 2027-01-10 puts airmouse, public-throwaway and radar inside 30 days; crowd-computer is older.
const now = () => new Date("2027-01-10T12:00:00Z");

const files: Record<string, string> = {
  "repos/Aabid-A/radar/contents/factory.json": "{}",
  "repos/Aabid-A/radar/contents/README.md": "# Radar Sweep\n\ntext",
  "repos/Aabid-A/radar/contents/GLOSSARY.md":
    "**Sweep**:\nA pass.\n\n**Blip**:\nA dot.\n",
};

function fakeGh(extra: Partial<Record<string, string | Error>> = {}) {
  const calls: string[][] = [];
  const gh: Gh = async (args) => {
    calls.push(args);
    if (args[0] === "repo") return recorded;
    const path = args[args.length - 1];
    const file = extra[path] ?? files[path];
    if (file instanceof Error) throw file;
    if (file === undefined) throw new GhError("not-found", "Not found.");
    return file;
  };
  return { gh, calls };
}

const names = async (settings = defaultSettings) => {
  const { gh } = fakeGh();
  const repos = await createRepoCatalog({ gh, now }).watched(settings);
  return repos.map((r) => r.name);
};

describe("watched repos", () => {
  it("are the repos pushed to in the last 30 days", async () => {
    expect(await names()).toEqual(["airmouse", "public-throwaway", "radar"]);
  });

  it("add pins and drop mutes", async () => {
    expect(
      await names({
        ...defaultSettings,
        pins: ["crowd-computer"],
        mutes: ["airmouse"],
      }),
    ).toEqual(["public-throwaway", "radar", "crowd-computer"]);
  });

  it("stay whole under focus, which only marks the focus repos", async () => {
    const { gh } = fakeGh();
    const repos = await createRepoCatalog({ gh, now }).watched({
      ...defaultSettings,
      focus: ["radar"],
    });
    expect(repos.map((r) => [r.name, r.focused])).toEqual([
      ["airmouse", false],
      ["public-throwaway", false],
      ["radar", true],
    ]);
  });

  it("carry description, factory flag and seed words", async () => {
    const { gh } = fakeGh();
    const repos = await createRepoCatalog({ gh, now }).watched(defaultSettings);
    const radar = repos.find((r) => r.name === "radar");
    expect(radar).toMatchObject({ factory: true, owner: "Aabid-A" });
    expect(radar?.seedWords).toEqual(["radar", "sweep", "blip"]);
    expect(repos[0]).toMatchObject({
      name: "airmouse",
      factory: false,
      seedWords: ["airmouse"],
    });
  });

  it("skip archived repos and trim descriptions", async () => {
    const gh: Gh = async (args) => {
      if (args[0] !== "repo") throw new GhError("not-found", "Not found.");
      return JSON.stringify([
        {
          name: "a",
          owner: { login: "me" },
          description: " Hi ",
          pushedAt: "2027-01-09T00:00:00Z",
          isArchived: false,
        },
        {
          name: "b",
          owner: { login: "me" },
          description: "",
          pushedAt: "2027-01-09T00:00:00Z",
          isArchived: true,
        },
      ]);
    };
    const repos = await createRepoCatalog({ gh, now }).watched(defaultSettings);
    expect(repos.map((r) => [r.name, r.description])).toEqual([["a", "Hi"]]);
  });
});

describe("session cache", () => {
  it("asks gh once until refreshed, and applies settings changes for free", async () => {
    const { gh, calls } = fakeGh();
    const catalog = createRepoCatalog({ gh, now });
    await catalog.watched(defaultSettings);
    const afterFirst = calls.length;
    expect(afterFirst).toBe(1 + 3 * 3);
    await catalog.watched({ ...defaultSettings, pins: ["crowd-computer"] });
    expect(calls.length).toBe(afterFirst + 3); // only the newly watched repo
    await catalog.watched({ ...defaultSettings, pins: ["crowd-computer"] });
    expect(calls.length).toBe(afterFirst + 3);
    catalog.refresh();
    await catalog.watched(defaultSettings);
    expect(calls.length).toBe(afterFirst + 3 + afterFirst);
  });

  it("does not cache a failure", async () => {
    let fail = true;
    const { gh } = fakeGh();
    const flaky: Gh = async (args) => {
      if (fail) throw new GhError("failed", ghMessages.failed);
      return gh(args);
    };
    const catalog = createRepoCatalog({ gh: flaky, now });
    await expect(catalog.watched(defaultSettings)).rejects.toThrow(
      ghMessages.failed,
    );
    fail = false;
    expect(await catalog.watched(defaultSettings)).toHaveLength(3);
  });
});

describe("errors", () => {
  it("passes on a signed-out gh", async () => {
    const signedOut: Gh = async () => {
      throw new GhError("signed-out", ghMessages.signedOut);
    };
    await expect(
      createRepoCatalog({ gh: signedOut, now }).watched(defaultSettings),
    ).rejects.toThrow(ghMessages.signedOut);
  });

  it("treats only a 404 as an absent file", async () => {
    const { gh } = fakeGh({
      "repos/Aabid-A/airmouse/contents/README.md": new GhError(
        "failed",
        ghMessages.failed,
      ),
    });
    await expect(
      createRepoCatalog({ gh, now }).watched(defaultSettings),
    ).rejects.toThrow(ghMessages.failed);
  });
});

describe("seedVocabulary", () => {
  it("writes the seed words and keeps corrections and nicknames", async () => {
    let saved = {
      ...defaultVocabulary,
      seeds: ["old"],
      corrections: { heard: "herdr" },
      nicknames: { thing: "airmouse" },
    };
    const store = {
      readVocabulary: async () => saved,
      writeVocabulary: async (v: typeof saved) => {
        saved = v;
      },
    };
    const { gh } = fakeGh();
    const repos = await createRepoCatalog({ gh, now }).watched(defaultSettings);
    await seedVocabulary(store, repos);
    expect(saved).toEqual({
      seeds: ["airmouse", "blip", "public", "radar", "sweep", "throwaway"],
      corrections: { heard: "herdr" },
      nicknames: { thing: "airmouse" },
    });
  });

  it("does not rewrite an unchanged vocabulary", async () => {
    let writes = 0;
    const store = {
      readVocabulary: async () => ({ ...defaultVocabulary, seeds: ["a"] }),
      writeVocabulary: async () => {
        writes += 1;
      },
    };
    await seedVocabulary(store, [
      {
        name: "a",
        owner: "me",
        description: "",
        pushedAt: "",
        factory: false,
        seedWords: ["a"],
      },
    ]);
    expect(writes).toBe(0);
  });
});
