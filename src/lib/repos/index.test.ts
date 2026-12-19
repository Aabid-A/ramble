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
  "repos/Aabid-A/radar/readme": "# Radar Sweep\n\ntext",
  "repos/Aabid-A/radar/contents/GLOSSARY.md":
    "**Sweep**:\nA pass.\n\n**Blip**:\nA dot.\n",
};

// Repos `gh repo list` doesn't return, reached with `gh repo view`.
const outside: Record<string, unknown> = {
  "acme/tools": {
    name: "tools",
    owner: { login: "acme" },
    description: "Shared tools",
    pushedAt: "2026-01-01T00:00:00Z",
    isArchived: false,
  },
};

function fakeGh(extra: Partial<Record<string, string | Error>> = {}) {
  const calls: string[][] = [];
  const gh: Gh = async (args) => {
    calls.push(args);
    if (args[1] === "view") {
      const found = outside[args[2]];
      if (!found) throw new GhError("not-found", "Not found.");
      return JSON.stringify(found);
    }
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

  it("shows a repo whose fetch failed as that repo and keeps the rest", async () => {
    const { gh } = fakeGh({
      "repos/Aabid-A/airmouse/readme": new GhError("failed", ghMessages.failed),
    });
    const repos = await createRepoCatalog({ gh, now }).watched(defaultSettings);
    expect(repos.map((r) => [r.name, r.checkError])).toEqual([
      ["airmouse", "Couldn't check airmouse"],
      ["public-throwaway", null],
      ["radar", null],
    ]);
    expect(repos.find((r) => r.name === "radar")?.factory).toBe(true);
  });

  it("stops everything when gh itself is missing", async () => {
    const { gh } = fakeGh({
      "repos/Aabid-A/airmouse/readme": new GhError(
        "missing",
        ghMessages.missing,
      ),
    });
    await expect(
      createRepoCatalog({ gh, now }).watched(defaultSettings),
    ).rejects.toThrow(ghMessages.missing);
  });
});

describe("pins", () => {
  it("keep an archived repo watched, which the listing alone would drop", async () => {
    const archived = JSON.stringify([
      {
        name: "old",
        owner: { login: "me" },
        description: "",
        pushedAt: "2027-01-09T00:00:00Z",
        isArchived: true,
      },
    ]);
    const gh: Gh = async (args) => {
      if (args[0] === "repo") return archived;
      throw new GhError("not-found", "Not found.");
    };
    const catalog = createRepoCatalog({ gh, now });
    expect(await catalog.watched(defaultSettings)).toEqual([]);
    const pinned = await catalog.watched({ ...defaultSettings, pins: ["old"] });
    expect(pinned.map((r) => r.name)).toEqual(["old"]);
  });

  it("reach a repo the listing doesn't return, by owner/name", async () => {
    const { gh, calls } = fakeGh();
    const repos = await createRepoCatalog({ gh, now }).watched({
      ...defaultSettings,
      pins: ["acme/tools"],
    });
    expect(repos.map((r) => r.name)).toContain("tools");
    expect(repos.find((r) => r.name === "tools")).toMatchObject({
      owner: "acme",
      description: "Shared tools",
    });
    expect(calls).toContainEqual([
      "repo",
      "view",
      "acme/tools",
      "--json",
      "name,owner,description,pushedAt,isArchived",
    ]);
  });

  it("show a pin that can't be reached as that repo", async () => {
    const { gh } = fakeGh();
    const repos = await createRepoCatalog({ gh, now }).watched({
      ...defaultSettings,
      pins: ["acme/gone"],
    });
    expect(repos.find((r) => r.name === "gone")?.checkError).toBe(
      "Couldn't check gone",
    );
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
      updateVocabulary: async (change: (v: typeof saved) => typeof saved) => {
        saved = change(saved);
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
    const current = { ...defaultVocabulary, seeds: ["a"] };
    const store = {
      updateVocabulary: async (
        change: (v: typeof current) => typeof current,
      ) => {
        if (change(current) !== current) writes += 1;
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
        archived: false,
        checkError: null,
      },
    ]);
    expect(writes).toBe(0);
  });
});
