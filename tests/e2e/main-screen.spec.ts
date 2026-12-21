// The main screen end to end: the real page and its audio in Chromium, a fake
// microphone, and the routes faked where they would call gh, whisper, `say` and
// the model. Each test records what Ramble spoke and what it asked GitHub to do.
import { writeFileSync } from "node:fs";

import {
  expect,
  test,
  type Locator,
  type Page,
  type PlaywrightWorkerArgs,
  type Request,
  type Route,
  type TestInfo,
} from "@playwright/test";

import type { Box } from "../ui/kit";
import { fakeMediaArgs } from "./browser";
import { longWav, tone, wav } from "./wav";

const T0 = "Since 07:40 yesterday: 1 need you, 0 in flight, 0 done.";
const ITEM = "1. radar: PR 14, 'Sweep', is waiting for your review.";
const END = "That's everything since 07:40 yesterday.";
const READ_BACK = "2 drafts: 1 for airmouse, 1 for radar. File them?";
const LIVE_OFF = {
  message:
    "Live text is off: ~/.ramble/models/ggml-base.en-q5_1.bin is missing. To turn it on, run:",
  command:
    "curl --create-dirs -L -o ~/.ramble/models/ggml-base.en-q5_1.bin https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en-q5_1.bin",
};
const WHISPER_MISSING =
  "whisper.cpp isn't installed. Run `brew install whisper-cpp`, then reload. Your audio is kept.";

const repos = [
  {
    fullName: "me/airmouse",
    name: "airmouse",
    focused: true,
    checkError: null,
  },
  { fullName: "me/radar", name: "radar", focused: false, checkError: null },
];

const item = {
  kind: "review",
  repoName: "radar",
  fullName: "me/radar",
  number: 14,
  title: "Sweep",
  url: "https://github.com/me/radar/pull/14",
  part: "needs-you",
  sentence: ITEM,
};

const update = {
  since: "2026-12-18T07:40:00Z",
  until: "2026-12-19T09:00:00Z",
  countLine: T0,
  sentences: [T0, ITEM, END],
  short: false,
  items: [item],
  unchecked: [],
};

const draft = (repo: string, title: string) => ({
  draft: {
    repo,
    target: { type: "new" },
    title,
    problem: "The cursor jumps.",
    wanted: "Wanted: it holds still.",
    limits: "",
    segmentIds: [0],
    unsure: [],
  },
  status: "pending",
  factory: true,
  error: null,
  url: null,
  label: null,
});

const ramble = {
  audioId: "a1",
  cleaned: "smooth the cursor and slow the sweep",
  segments: [
    {
      id: 0,
      text: "smooth the cursor",
      repo: "me/airmouse",
      close: [],
      issue: null,
    },
    { id: 1, text: "slow the sweep", repo: "me/radar", close: [], issue: null },
  ],
  repos: [],
  drafts: [
    draft("me/airmouse", "Smooth the cursor while pinching"),
    draft("me/radar", "Slow the sweep down"),
  ],
  phase: "readback",
  say: READ_BACK,
};

type Fakes = {
  spoken: string[];
  writes: unknown[];
  /** Answers, in order, from the fake whisper. */
  heard: string[];
  rambleStream: object[];
  /** A sentence whose audio never arrives, so it is still playing when the owner taps. */
  hold?: string;
  /** Holds the reply "prepare" request until this settles. */
  prepareGate?: Promise<void>;
  /** A ramble answer the server can't use: Ramble says it is not understood. */
  unheard?: string;
  /** Live text passes, in order; the last repeats. "missing": the small model isn't installed. */
  live?: string[] | "missing";
  /** How many live text passes were asked for. */
  livePasses?: number;
  /** Each live text pass takes this long to answer. */
  liveDelayMs?: number;
  /** Holds a spoken command until this settles. */
  commandGate?: Promise<void>;
  /** The words each transcription was told to expect, one list per tap. */
  hints?: string[][];
  /** Drafting failed: any answer but "try again" gets this failure back, as the server does. */
  failed?: { say: string; ramble: object };
};

/** The `expect` words a transcription request carries; none when it has no list. */
function hintsOf(req: Request): string[] {
  const list = new URL(req.url()).searchParams.get("expect");
  return list ? list.split(",") : [];
}

/** One string field of a request's JSON body, or "" when it isn't there. */
function field(req: Request, name: string): string {
  return fieldOf(req.postDataJSON(), name);
}

/** One string field of a parsed JSON body, or "" when it isn't there. */
function fieldOf(body: unknown, name: string): string {
  if (typeof body !== "object" || body === null) return "";
  const value: unknown = Object.getOwnPropertyDescriptor(body, name)?.value;
  return typeof value === "string" ? value : "";
}

/**
 * Chromium's default fake microphone can be too quiet to pass the "barely heard"
 * check, so a test that listens for a while opens its own browser with a loud tone
 * as the microphone. Close the browser when done.
 */
async function loudMicPage(
  playwright: PlaywrightWorkerArgs["playwright"],
  baseURL: string | undefined,
  testInfo: TestInfo,
) {
  const mic = testInfo.outputPath("tone.wav");
  writeFileSync(mic, tone());
  const browser = await playwright.chromium.launch({
    args: [...fakeMediaArgs, `--use-file-for-fake-audio-capture=${mic}`],
  });
  const context = await browser.newContext({
    baseURL,
    permissions: ["microphone"],
  });
  const page = await context.newPage();
  // Record the loudest input the page's analysers read, so a test can wait
  // until the microphone has heard the tone instead of sleeping.
  await page.addInitScript(() => {
    const read = AnalyserNode.prototype.getFloatTimeDomainData;
    const w = window as Window & { loudest?: number };
    w.loudest = 0;
    AnalyserNode.prototype.getFloatTimeDomainData = function (array) {
      read.call(this, array);
      let sum = 0;
      for (const v of array) sum += v * v;
      w.loudest = Math.max(w.loudest ?? 0, Math.sqrt(sum / array.length));
    };
  });
  const loudest = () =>
    page.evaluate(() => (window as Window & { loudest?: number }).loudest);
  return { browser, page, loudest };
}

/** A ramble's fakes with live text passes that say `live`. */
async function rambleFakes(page: Page, live: Fakes["live"]) {
  const f: Fakes = {
    spoken: [],
    writes: [],
    heard: [],
    rambleStream: stream,
    live,
  };
  await fake(page, f);
  return f;
}

async function fake(page: Page, f: Fakes) {
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ json: body, status });
  await page.route("**/api/repos**", (r) => json(r, { repos }));
  await page.route("**/api/update", (r) => json(r, update));
  await page.route("**/api/update/heard", (r) => {
    f.writes.push({ heard: r.request().postDataJSON() });
    return r.fulfill({ status: 204 });
  });
  await page.route("**/api/speech", (r) => {
    const sentence = field(r.request(), "sentence");
    f.spoken.push(sentence);
    if (sentence === f.hold) return; // never answered: Space stops it
    // The revise read-back plays for a second, so the status line it sets is
    // on screen long enough to assert; a 50 ms clip raced the assertion.
    const body = sentence.startsWith("Revise on ") ? longWav(1) : wav();
    return r.fulfill({ body, contentType: "audio/wav" });
  });
  await page.route("**/api/transcribe**", async (r) => {
    if (r.request().method() === "DELETE") return r.fulfill({ status: 204 });
    if (new URL(r.request().url()).searchParams.get("live") === "1") {
      if (r.request().method() === "GET")
        return json(r, { off: f.live === "missing" ? LIVE_OFF : null });
      const n = (f.livePasses = (f.livePasses ?? 0) + 1);
      if (f.liveDelayMs)
        await new Promise((done) => setTimeout(done, f.liveDelayMs));
      if (f.live === "missing")
        return json(r, { error: "live-off", message: LIVE_OFF.message }, 503);
      return json(r, { text: f.live?.[Math.min(n, f.live.length) - 1] ?? "" });
    }
    f.hints?.push(hintsOf(r.request()));
    return json(r, { audioId: "a2", text: f.heard.shift() ?? "" });
  });
  await page.route("**/api/rambles", (r) => {
    const req = r.request();
    if (req.method() === "GET") return json(r, { ramble: null });
    if (req.headers()["content-type"]?.startsWith("application/json")) {
      const text = field(req, "text");
      f.writes.push({ ramble: text });
      if (f.failed && text !== "try again") return json(r, f.failed);
      if (text === f.unheard)
        return json(r, { say: `I didn't get that. ${READ_BACK}`, ramble });
      if (text.startsWith("drop "))
        return json(r, {
          say: "Dropped draft 1.",
          ramble: { ...ramble, drafts: ramble.drafts.slice(1) },
        });
      const filed = {
        ...ramble,
        drafts: ramble.drafts.map((d, i) => ({
          ...d,
          status: "filed",
          url: `https://github.com/me/x/issues/${31 + i}`,
          label: i === 0 ? "airmouse #31" : "radar #4",
        })),
        say: "Filed 2: airmouse #31, radar #4.",
      };
      return json(r, { say: filed.say, ramble: filed });
    }
    return r.fulfill({
      contentType: "application/x-ndjson",
      body: f.rambleStream.map((e) => JSON.stringify(e)).join("\n") + "\n",
    });
  });
  await page.route("**/api/commands", async (r) => {
    await f.commandGate;
    const text = field(r.request(), "text");
    if (text === "yes") return json(r, { command: { kind: "yes" } });
    return json(r, {
      command: {
        kind: "revise",
        target: { kind: "current" },
        words: "make the sweep slower",
      },
      index: 0,
    });
  });
  await page.route("**/api/replies", async (r) => {
    if (field(r.request(), "step") === "prepare") {
      await f.prepareGate;
      return json(r, {
        ok: true,
        action: {
          kind: "revise",
          repo: "me/radar",
          number: 14,
          isPr: true,
          words: "make the sweep slower",
        },
        say: "Revise on radar PR 14: make the sweep slower. Send?",
      });
    }
    f.writes.push({ reply: r.request().postDataJSON() });
    return json(r, { say: "Sent." });
  });
}

/** Speaks a ramble and waits at the read-back for the owner's answer. */
async function rambleToListening(page: Page) {
  await page.goto("/");
  await expect(page.getByText(T0)).toBeVisible();
  await page.keyboard.press("Space");
  await page.keyboard.press("Space");
  await expect(
    page.getByRole("button", { name: /Stop listening/ }),
  ).toBeVisible();
}

const stream = [
  {
    type: "transcription",
    audioId: "a1",
    text: "smooth the cursor and slow the sweep",
    ms: 900,
  },
  {
    type: "stage",
    stage: "cleaning",
    output: "smooth the cursor and slow the sweep",
    ms: 2,
    events: [],
  },
  {
    type: "stage",
    stage: "splitting",
    output: ["smooth the cursor", "slow the sweep"],
    ms: 1,
    events: [],
  },
  {
    type: "drafting",
    ms: 1800,
    drafts: [],
    tokens: { input: 900, output: 240 },
  },
  { type: "say", say: READ_BACK, ramble },
];

test("ramble, read-back, yes: the drafts become links", async ({ page }) => {
  const f: Fakes = {
    spoken: [],
    writes: [],
    heard: ["yes"],
    rambleStream: stream,
  };
  await fake(page, f);
  await page.goto("/");

  await expect(page.getByText(T0)).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Start a ramble/ }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /Play update/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Stages/ })).toHaveAttribute(
    "aria-expanded",
    "false",
  );

  await page.keyboard.press("Space");
  await expect(page.getByRole("status")).toContainText("Listening");
  await expect(
    page.getByRole("button", { name: /Stop and draft/ }),
  ).toBeVisible();
  await page.keyboard.press("Space");

  // The read-back is spoken and shown, then Ramble listens for the yes.
  await expect(
    page.getByRole("heading", { name: "Ready to file" }),
  ).toBeVisible();
  await expect(page.getByText(`“${READ_BACK}”`)).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Stop listening/ }),
  ).toBeVisible();
  expect(f.spoken).toContain(READ_BACK);

  // Esc cancels: nothing is written. "File drafts" reads back again and listens.
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: /Start a ramble/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "File drafts" }).click();
  await expect(
    page.getByRole("button", { name: /Stop listening/ }),
  ).toBeVisible();
  expect(f.spoken.filter((s) => s === READ_BACK)).toHaveLength(2);
  expect(f.writes).toEqual([]);

  await page.keyboard.press("Space");
  await expect(
    page.getByRole("link", { name: "airmouse #31" }),
  ).toHaveAttribute("href", "https://github.com/me/x/issues/31");
  expect(f.writes).toEqual([{ ramble: "yes" }]);
  await expect(page.getByText("To drafts", { exact: false })).not.toContainText(
    "—",
  );

  await page.getByRole("button", { name: /Stages/ }).click();
  await expect(
    page.getByText("smooth the cursor and slow the sweep").first(),
  ).toBeVisible();
  await page.screenshot({ path: ".artifacts/e2e/filed.png", fullPage: true });
});

test("Drop while Ramble waits for the answer: the draft goes, nothing filed", async ({
  page,
}) => {
  const f: Fakes = {
    spoken: [],
    writes: [],
    heard: [],
    rambleStream: stream,
  };
  await fake(page, f);
  await rambleToListening(page);
  await expect(page.getByRole("status")).toContainText(
    "Say yes, no, drop or redo",
  );

  // Drop is clicked while Ramble listens: listening stops, and the drop is sent.
  await page.getByRole("button", { name: "Drop draft 1" }).click();
  await expect(page.getByText("Dropped draft 1.")).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Stop listening/ }),
  ).toHaveCount(0);
  expect(f.writes).toEqual([{ ramble: "drop 1" }]);
  await expect(page.getByRole("link", { name: /#31/ })).toHaveCount(0);
});

test("Stop listening on an answer Ramble didn't get: said once, then idle", async ({
  page,
}) => {
  await loudMic(page);
  const f: Fakes = {
    spoken: [],
    writes: [],
    heard: ["mumble", "yes"],
    rambleStream: stream,
    unheard: "mumble",
  };
  await fake(page, f);
  await rambleToListening(page);

  await page.getByRole("button", { name: /Stop listening/ }).click();
  await expect(page.getByText(`I didn't get that. ${READ_BACK}`)).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Start a ramble/ }),
  ).toBeVisible();
  await expect(page.getByRole("status")).not.toContainText("Listening");
  expect(
    f.spoken.filter((s) => s.startsWith("I didn't get that.")),
  ).toHaveLength(1);

  // The next Space answers the same question; it is not a new ramble. A loud
  // microphone never ends on silence, so a second Space ends it.
  await answerByTap(page);
  await expect(
    page.getByRole("link", { name: "airmouse #31" }),
  ).toHaveAttribute("href", "https://github.com/me/x/issues/31");
  expect(f.writes).toEqual([{ ramble: "mumble" }, { ramble: "yes" }]);
});

// A second try at a question Ramble couldn't use. The default fake microphone
// is too quiet to count as heard, so these tests make every reading loud: each
// tap is heard at once, and none ends on silence, so Space ends it.
async function loudMic(page: Page) {
  await page.addInitScript(() => {
    AnalyserNode.prototype.getFloatTimeDomainData = function (out) {
      out.fill(0.5);
    };
  });
}

/** Space starts listening for the answer; Space again stops it. */
async function answerByTap(page: Page) {
  await page.keyboard.press("Space");
  await expect(
    page.getByRole("button", { name: /Stop listening/ }),
  ).toBeVisible();
  await page.keyboard.press("Space");
}

/**
 * Waits at the read-back with a loud microphone, has the owner do `first`,
 * which Ramble doesn't get, then answers "yes" with a tap. Returns the
 * fakes, with the expected words each transcription carried.
 */
async function secondTry(
  page: Page,
  unheard: string,
  heard: string[],
  first: () => Promise<void>,
): Promise<Fakes> {
  await loudMic(page);
  const f: Fakes = {
    spoken: [],
    writes: [],
    heard: [...heard, "yes"],
    rambleStream: stream,
    unheard,
    hints: [],
  };
  await fake(page, f);
  await rambleToListening(page);
  await first();
  await expect(page.getByText(`I didn't get that. ${READ_BACK}`)).toBeVisible();
  await answerByTap(page);
  await expect(page.getByRole("link", { name: "airmouse #31" })).toBeVisible();
  expect(f.writes).toEqual([{ ramble: unheard }, { ramble: "yes" }]);
  return f;
}

/** The words an answer to READ_BACK expects: its repos among them. */
const readBackHints = expect.arrayContaining(["airmouse", "radar", "yes"]);

test("a second try at the read-back still hears its repos", async ({
  page,
}) => {
  const f = await secondTry(page, "mumble", ["mumble"], () =>
    page.getByRole("button", { name: /Stop listening/ }).click(),
  );
  // Both taps answer the read-back, which names airmouse and radar.
  expect(f.hints).toEqual([readBackHints, readBackHints]);
});

test("after a Drop Ramble didn't get, the next tap still hears the read-back's repos", async ({
  page,
}) => {
  const f = await secondTry(page, "drop 1", [], () =>
    page.getByRole("button", { name: "Drop draft 1" }).click(),
  );
  expect(f.hints).toEqual([readBackHints]);
});

test("after a Redo Ramble didn't get, the next tap still hears the read-back's repos", async ({
  page,
}) => {
  const f = await secondTry(page, "redo 1: mumble", ["mumble"], async () => {
    await page.getByRole("button", { name: "Redo draft 1" }).click();
    await expect(
      page.getByRole("button", { name: /Stop listening/ }),
    ).toBeVisible();
    await page.keyboard.press("Space"); // done talking
  });
  // A redo's new words are free speech; the try after it answers the read-back.
  expect(f.hints).toEqual([[], readBackHints]);
});

const DRAFTING_FAILED =
  "Drafting failed. The model didn't answer. Say 'try again'.";

/**
 * Rambles with a loud microphone until drafting fails. Every answer but "try
 * again" gets the failure back, as the server does. Returns the fakes, with
 * the expected words each transcription carried.
 */
async function draftingFails(page: Page, heard: string[]): Promise<Fakes> {
  await loudMic(page);
  const failed = {
    say: DRAFTING_FAILED,
    ramble: { ...ramble, drafts: [], phase: "failed", say: DRAFTING_FAILED },
  };
  const f: Fakes = {
    spoken: [],
    writes: [],
    heard,
    rambleStream: [...stream.slice(0, -1), { type: "say", ...failed }],
    hints: [],
    failed,
  };
  await fake(page, f);
  await page.goto("/");
  await expect(page.getByText(T0)).toBeVisible();
  await page.keyboard.press("Space");
  await expect(
    page.getByRole("button", { name: /Stop and draft/ }),
  ).toBeVisible();
  await page.keyboard.press("Space");
  await expect(page.getByText(DRAFTING_FAILED)).toBeVisible();
  return f;
}

test("after drafting fails, the next tap expects try again", async ({
  page,
}) => {
  const f = await draftingFails(page, ["try again"]);
  await answerByTap(page);
  await expect.poll(() => f.writes).toEqual([{ ramble: "try again" }]);
  expect(f.hints).toEqual([["try", "again"]]);
});

test("after drafting fails and an answer that isn't try again, the next tap still expects try again", async ({
  page,
}) => {
  const f = await draftingFails(page, ["mumble", "try again"]);

  // "mumble" isn't "try again": the server says the failure again.
  await answerByTap(page);
  await expect.poll(() => f.spoken).toContain(DRAFTING_FAILED);
  await expect(
    page.getByRole("button", { name: /Start a ramble/ }),
  ).toBeVisible();

  await answerByTap(page);
  await expect
    .poll(() => f.writes)
    .toEqual([{ ramble: "mumble" }, { ramble: "try again" }]);
  expect(f.hints).toEqual([
    ["try", "again"],
    ["try", "again"],
  ]);
});

test("play update, revise, yes: Sent, and the update ends", async ({
  page,
}) => {
  await loudMic(page);
  const f: Fakes = {
    spoken: [],
    writes: [],
    heard: ["revise: make the sweep slower", "yes"],
    rambleStream: [],
    hold: ITEM,
  };
  await fake(page, f);
  await page.goto("/");
  await expect(page.getByText(T0)).toBeVisible();

  await page.keyboard.press("u");
  const playing = page.locator('li[aria-current="true"]');
  await expect(playing).toContainText("radar: PR 14");

  // Tapping Space during speech stops it and listens.
  await page.keyboard.press("Space");
  await expect(page.getByRole("status")).toContainText("Listening");
  await page.keyboard.press("Space");
  await expect(page.getByRole("status")).toContainText(
    "Revise on radar PR 14: make the sweep slower. Send?",
  );
  await expect(
    page.getByRole("button", { name: /Stop listening/ }),
  ).toBeVisible();
  expect(f.writes).toEqual([]);

  await page.keyboard.press("Space");
  await expect(page.getByText("Heard", { exact: true })).toBeVisible();
  await expect(page.getByText("Sent", { exact: true })).toBeVisible();
  expect(f.spoken).toEqual(expect.arrayContaining(["Sent.", END]));
  expect(f.spoken.at(-1)).toBe(END);
  expect(f.writes).toEqual([
    { reply: expect.objectContaining({ step: "confirm" }) },
    { heard: { through: update.until } },
  ]);
  await page.screenshot({ path: ".artifacts/e2e/sent.png", fullPage: true });
});

test("at a reply's read-back only a whole natural yes sends", async ({
  page,
}) => {
  await loudMic(page);
  const notAYes = [
    "yes, but change the title",
    "yeah, also add a dark mode",
    "okay wait",
    "file it under radar",
    "I don't know, sure I guess",
  ];
  const f: Fakes = {
    spoken: [],
    writes: [],
    heard: ["revise: make the sweep slower", ...notAYes, "yes, go ahead"],
    rambleStream: [],
    hold: ITEM,
  };
  await fake(page, f);
  // as the server parses them: none of the answers is a command
  await page.route("**/api/commands", (r) => {
    const text = field(r.request(), "text");
    return r.fulfill({
      json: text.startsWith("revise:")
        ? {
            command: {
              kind: "revise",
              target: { kind: "current" },
              words: "make the sweep slower",
            },
            index: 0,
          }
        : { command: { kind: "unrecognised", say: "" } },
    });
  });
  await page.goto("/");
  await expect(page.getByText(T0)).toBeVisible();
  await page.keyboard.press("u");
  await expect(page.locator('li[aria-current="true"]')).toContainText(
    "radar: PR 14",
  );
  await answerByTap(page);

  const listening = page.getByRole("button", { name: /Stop listening/ });
  const nothingSent =
    "Nothing sent yet. Say yes to send, or redo and what to change.";
  for (let i = 0; i < notAYes.length; i++) {
    await expect(listening).toBeVisible();
    await page.keyboard.press("Space");
    await expect
      .poll(() => f.spoken.filter((s) => s === nothingSent).length)
      .toBe(i + 1);
    expect(f.writes).toEqual([]);
  }

  await expect(listening).toBeVisible();
  await page.keyboard.press("Space");
  await expect(page.getByText("Sent", { exact: true })).toBeVisible();
  expect(f.writes[0]).toEqual({
    reply: expect.objectContaining({ step: "confirm" }),
  });
});

test("an approval's read-back offers yes or no, never a redo", async ({
  page,
}) => {
  await loudMic(page);
  const f: Fakes = {
    spoken: [],
    writes: [],
    heard: ["approve", "yes, but wait"],
    rambleStream: [],
    hold: ITEM,
  };
  await fake(page, f);
  await page.route("**/api/commands", (r) =>
    r.fulfill({
      json:
        field(r.request(), "text") === "approve"
          ? {
              command: { kind: "approve", target: { kind: "current" } },
              index: 0,
            }
          : { command: { kind: "unrecognised", say: "" } },
    }),
  );
  await page.goto("/");
  await expect(page.getByText(T0)).toBeVisible();
  await page.keyboard.press("u");
  await expect(page.locator('li[aria-current="true"]')).toContainText(
    "radar: PR 14",
  );
  await answerByTap(page);

  await expect(
    page.getByRole("button", { name: /Stop listening/ }),
  ).toBeVisible();
  await page.keyboard.press("Space");
  await expect
    .poll(() => f.spoken)
    .toContain("Nothing sent yet. Say yes to send, or no.");
  expect(f.writes).toEqual([]);
});

test("Nothing filed yet keeps the question open for the next tap", async ({
  page,
}) => {
  const nothingFiled =
    "Nothing filed yet. Say yes to file, or redo and what to change.";
  await loudMic(page);
  const f: Fakes = {
    spoken: [],
    writes: [],
    heard: ["okay wait", "yes"],
    rambleStream: stream,
  };
  await fake(page, f);
  await page.route("**/api/rambles", (r) =>
    r.request().method() === "POST" &&
    field(r.request(), "text") === "okay wait"
      ? r.fulfill({ json: { say: nothingFiled, ramble } })
      : r.fallback(),
  );
  await rambleToListening(page);
  await page.keyboard.press("Space");
  await expect(page.getByText(nothingFiled)).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Start a ramble/ }),
  ).toBeVisible();
  await answerByTap(page);
  await expect(page.getByRole("link", { name: "airmouse #31" })).toBeVisible();
  expect(f.writes).toEqual([{ ramble: "yes" }]);
});

test("Esc while a reply is prepared: nothing spoken, nothing sent", async ({
  page,
}) => {
  let release = () => {};
  const f: Fakes = {
    spoken: [],
    writes: [],
    heard: ["revise: make the sweep slower", "yes"],
    rambleStream: [],
    hold: ITEM,
    prepareGate: new Promise<void>((done) => (release = done)),
  };
  await fake(page, f);
  await page.goto("/");
  await expect(page.getByText(T0)).toBeVisible();

  await page.keyboard.press("u");
  await expect(page.locator('li[aria-current="true"]')).toContainText(
    "radar: PR 14",
  );
  await page.keyboard.press("Space");
  await expect(page.getByRole("status")).toContainText("Listening");
  const prepare = page.waitForRequest(
    (req) =>
      req.url().endsWith("/api/replies") && field(req, "step") === "prepare",
  );
  await page.keyboard.press("Space");
  await prepare;

  // Esc while the work loads: the screen says so and ignores new taps.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("status")).toContainText("Stopping");
  await page.keyboard.press("Space");
  await expect(page.getByRole("status")).not.toContainText("Listening");

  release();
  await expect(
    page.getByRole("button", { name: /Start a ramble/ }),
  ).toBeVisible();
  const readBack = "Revise on radar PR 14: make the sweep slower. Send?";
  expect(f.spoken).not.toContain(readBack);
  await expect(page.getByText(readBack)).toHaveCount(0);

  // The next Space starts a new ramble, not an answer to the unheard read-back.
  await page.keyboard.press("Space");
  await expect(
    page.getByRole("button", { name: /Stop and draft/ }),
  ).toBeVisible();
  expect(f.writes).toEqual([]);
});

test("live text: words show while rambling, the newest dimmer", async ({
  playwright,
  baseURL,
}, testInfo) => {
  const { page, browser } = await loudMicPage(playwright, baseURL, testInfo);
  try {
    // the second pass runs to several lines
    const newest =
      "cursor and slow the sweep down at night so it doesn't wake me up, and keep the pointer still while I pinch, then let it move again once my fingers let go of it";
    const f = await rambleFakes(page, ["smooth the", `smooth the ${newest}`]);
    const origins = new Set<string>();
    page.on("request", (req) => void origins.add(new URL(req.url()).origin));
    await page.setViewportSize({ width: 375, height: 800 }); // the narrowest width
    await page.goto("/");
    await expect(page.getByText(T0)).toBeVisible();

    await page.keyboard.press("Space");
    await expect(page.getByText("smooth the", { exact: true })).toBeVisible();
    const stop = page.getByRole("button", { name: /Stop and draft/ });
    const before = await stop.boundingBox();
    await expect(page.getByText("smooth the cursor and")).toBeVisible();
    // the live text holds its lines from the first tap: the controls don't move
    expect(await stop.boundingBox()).toEqual(before);
    // the second pass heard "smooth the" again, so only the words after it are dimmer
    const color = (text: string) =>
      page
        .getByText(text, { exact: true })
        .evaluate((el) => getComputedStyle(el).color);
    expect(await color(newest)).not.toBe(await color(`smooth the ${newest}`));
    await page.screenshot({
      path: ".artifacts/e2e/live-text-375.png",
      fullPage: true,
    });

    await page.keyboard.press("Space");
    await expect(
      page.getByRole("heading", { name: "Ready to file" }),
    ).toBeVisible();
    // the drafts come from the transcription, as before; the live words are gone
    await expect(page.getByText("smooth the cursor and")).toHaveCount(0);
    // (that no pass runs after the stop is proven on a fake clock in partial.test.ts)
    expect(f.livePasses).toBeGreaterThanOrEqual(2);
    // audio and text stay on the Mac: the page talks only to its own server
    expect([...origins]).toEqual([new URL(page.url()).origin]);
  } finally {
    await browser.close();
  }
});

test("live text: the transcription replaces the live words when listening stops", async ({
  playwright,
  baseURL,
}, testInfo) => {
  const { page, browser } = await loudMicPage(playwright, baseURL, testInfo);
  try {
    let release = () => {};
    const f: Fakes = {
      spoken: [],
      writes: [],
      heard: ["Revise: make the sweep slower."],
      rambleStream: [],
      hold: ITEM,
      live: ["revise make the"],
      commandGate: new Promise<void>((done) => (release = done)),
    };
    await fake(page, f);
    await page.goto("/");
    await expect(page.getByText(T0)).toBeVisible();
    await page.keyboard.press("u");
    await expect.poll(() => f.spoken).toContain(ITEM); // the item is playing

    await page.keyboard.press("Space");
    await expect(page.getByText("revise make the")).toBeVisible();
    await page.keyboard.press("Space");
    // while the command is worked out, the transcription shows in the live words' place
    await expect(
      page.getByText("Revise: make the sweep slower."),
    ).toBeVisible();
    await expect(page.getByText("revise make the")).toHaveCount(0);
    release();
    await expect(page.getByRole("status")).toContainText(
      "Revise on radar PR 14: make the sweep slower. Send?",
    );
  } finally {
    await browser.close();
  }
});

test("live text model missing: listening works, the stage panel names the command, the next tap checks again", async ({
  playwright,
  baseURL,
}, testInfo) => {
  const { page, browser } = await loudMicPage(playwright, baseURL, testInfo);
  try {
    const f = await rambleFakes(page, "missing");
    await page.goto("/");
    await expect(page.getByText(T0)).toBeVisible();
    // named on open, before the first tap
    await page.getByRole("button", { name: /Stages/ }).click();
    const off = page.getByText(/^Live text is off/);
    await expect(off).toHaveText(`${LIVE_OFF.message} ${LIVE_OFF.command}`);
    await page.screenshot({
      path: ".artifacts/e2e/live-text-off.png",
      fullPage: true,
    });

    await page.keyboard.press("Space");
    await expect(
      page.getByRole("button", { name: /Stop and draft/ }),
    ).toBeVisible();
    // listen for more than two beats of page time: a live pass would have gone by now
    const now = () => page.evaluate(() => performance.now());
    const from = await now();
    await expect.poll(now).toBeGreaterThan(from + 2200);
    expect(f.livePasses ?? 0).toBe(0); // the page knew from the open: no pass is sent
    await expect(off).toHaveText(`${LIVE_OFF.message} ${LIVE_OFF.command}`);
    // no live text area at all, so the screen is laid out as before live text
    const liveText = page.locator(".ms-live");
    await expect(liveText).toHaveCount(0);
    await page.screenshot({
      path: ".artifacts/e2e/live-text-off-listening.png",
    });

    // while the ramble is worked on, its transcription isn't shown there either
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    await page.route("**/api/rambles", async (r) => {
      await held;
      return r.fallback();
    });
    // the owner runs the command; the next listen (here, for the answer to the
    // read-back) checks again, with no reload
    f.live = ["drop the"];
    await page.keyboard.press("Space");
    await expect(
      page.getByRole("button", { name: /Start a ramble/ }),
    ).toBeDisabled();
    await expect(liveText).toHaveCount(0);
    await page.screenshot({ path: ".artifacts/e2e/live-text-off-working.png" });
    release();
    await expect(
      page.getByRole("heading", { name: "Ready to file" }),
    ).toBeVisible();
    await expect(page.getByText("drop the", { exact: true })).toBeVisible();
    await expect(off).toHaveCount(0);
  } finally {
    await browser.close();
  }
});

test("live text slow pass: live text pauses, the final transcription still comes", async ({
  playwright,
  baseURL,
}, testInfo) => {
  const { page, browser } = await loudMicPage(playwright, baseURL, testInfo);
  try {
    const f = await rambleFakes(page, ["smooth the"]);
    f.liveDelayMs = 1600; // past the 1.5 s limit
    await page.goto("/");
    await expect(page.getByText(T0)).toBeVisible();

    await page.keyboard.press("Space");
    // the slow pass's words still show; then live text pauses for this recording
    await expect(page.getByText("smooth the", { exact: true })).toBeVisible();
    // two more beats of page time: a pass that hadn't paused would have started
    const now = () => page.evaluate(() => performance.now());
    const from = await now();
    await expect.poll(now).toBeGreaterThan(from + 2200);
    expect(f.livePasses).toBe(1);

    await page.keyboard.press("Space");
    await expect(
      page.getByRole("heading", { name: "Ready to file" }),
    ).toBeVisible();
    expect(f.livePasses).toBe(1);
  } finally {
    await browser.close();
  }
});

test("whisper missing: the error names the next step", async ({ page }) => {
  const f: Fakes = {
    spoken: [],
    writes: [],
    heard: [],
    rambleStream: [{ type: "error", message: WHISPER_MISSING, audioId: "a1" }],
  };
  await fake(page, f);
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/");
  await expect(page.getByText(T0)).toBeVisible();

  await page.getByRole("button", { name: "Voice visual" }).click();
  await expect(
    page.getByRole("button", { name: "Voice visual" }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Voice visual" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "whisper" }),
  ).toHaveText(WHISPER_MISSING);
  await expect(
    page.getByRole("button", { name: "Voice visual" }),
  ).toBeFocused();

  const sideways = await page.evaluate(
    () => document.documentElement.scrollWidth > innerWidth,
  );
  expect(sideways).toBe(false);
  await page.screenshot({
    path: ".artifacts/e2e/whisper-missing-375.png",
    fullPage: true,
  });
});

test("repo strip: mute, watch again and focus, each saved at once", async ({
  page,
}) => {
  const f: Fakes = { spoken: [], writes: [], heard: [], rambleStream: [] };
  await fake(page, f);
  const json = (route: Route, body: unknown) => route.fulfill({ json: body });
  // The strip's settings: each click runs the same command as the spoken one.
  const state = repos.map((r) => ({ ...r, muted: false }));
  const posted: unknown[] = [];
  await page.route("**/api/repos**", (r) => {
    if (r.request().method() === "POST") {
      const body: unknown = r.request().postDataJSON();
      const action = fieldOf(body, "action");
      posted.push(body);
      const row = state.find((x) => x.fullName === fieldOf(body, "repo"));
      if (row && action === "mute") row.muted = true;
      if (row && action === "watch") row.muted = false;
      if (row && action === "focus") row.focused = !row.focused;
    }
    return json(r, { repos: state });
  });
  await page.goto("/");
  const strip = page.getByLabel("Watched repos");
  await expect(strip.getByText("Watching 2")).toBeVisible();

  // Mute by click: radar leaves the watched count and stays in a dimmed Muted group.
  await strip.getByRole("button", { name: "radar", exact: true }).click();
  await expect(strip.getByText("Watching 1")).toBeVisible();
  const muted = strip.locator(".ms-muted-group");
  await expect(muted.getByRole("button", { name: "radar" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );

  // Watch again from the keyboard: Enter on the focused muted repo.
  await muted.getByRole("button", { name: "radar" }).focus();
  await page.keyboard.press("Enter");
  await expect(strip.getByText("Watching 2")).toBeVisible();
  await expect(strip.locator(".ms-muted-group")).toHaveCount(0);
  await expect(
    strip.getByRole("button", { name: "radar", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");

  // Focus radar: it joins the Focus group and its focus toggle is pressed.
  await strip.getByRole("button", { name: "Focus on radar" }).click();
  await expect(
    strip
      .locator(".ms-focus")
      .getByRole("button", { name: "radar", exact: true }),
  ).toBeVisible();
  await expect(
    strip.getByRole("button", { name: "Focus on radar" }),
  ).toHaveAttribute("aria-pressed", "true");

  await strip.scrollIntoViewIfNeeded();
  await page.screenshot({
    path: ".artifacts/e2e/repo-strip.png",
    clip: await strip.boundingBox().then((b) => ({ ...b!, x: 0, width: 1280 })),
  });

  expect(posted).toEqual([
    { action: "mute", repo: "me/radar" },
    { action: "watch", repo: "me/radar" },
    { action: "focus", repo: "me/radar" },
  ]);
});

test("U after a finished update gathers a fresh one and plays it", async ({
  page,
}) => {
  const f: Fakes = { spoken: [], writes: [], heard: [], rambleStream: [] };
  await fake(page, f);
  let gathers = 0;
  await page.route("**/api/update", (r) => {
    gathers++;
    return r.fulfill({ json: update });
  });
  await page.goto("/");
  await expect(page.getByText(T0)).toBeVisible();
  const opened = gathers; // dev mode may run the open effect twice

  await page.keyboard.press("u");
  await expect(page.getByText("Heard", { exact: true })).toBeVisible();
  expect(gathers).toBe(opened); // the first play uses what was gathered on open

  await page.keyboard.press("u");
  await expect.poll(() => gathers).toBe(opened + 1);
  await expect.poll(() => f.spoken.filter((s) => s === END).length).toBe(2);
});

test("focus change gathers the update again and the count follows", async ({
  page,
}) => {
  const f: Fakes = { spoken: [], writes: [], heard: [], rambleStream: [] };
  await fake(page, f);
  const state = repos.map((r) => ({ ...r, muted: false }));
  await page.route("**/api/repos**", (r) => {
    if (r.request().method() === "POST") state[1]!.focused = true;
    return r.fulfill({ json: { repos: state } });
  });
  let release = () => {};
  const gate = new Promise<void>((res) => (release = res));
  await page.route("**/api/update", async (r) => {
    if (!state[1]!.focused) return r.fulfill({ json: update });
    await gate;
    return r.fulfill({
      json: { ...update, countLine: "Since 07:40 yesterday: 2 need you." },
    });
  });
  await page.goto("/");
  await expect(page.getByText(T0)).toBeVisible();

  await page
    .getByLabel("Watched repos")
    .getByRole("button", { name: "Focus on radar" })
    .click();
  await expect(page.locator(".ms-count")).toHaveText("Checking…");
  release();
  await expect(page.locator(".ms-count")).toHaveText(
    "Since 07:40 yesterday: 2 need you.",
  );
});

/** The running CSS animation on the element, as the page reports it. */
const arrival = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => {
      const css = getComputedStyle(el);
      // the token, resolved the way the browser writes a curve
      const probe = document.createElement("i");
      probe.style.animationTimingFunction = "var(--ease-out)";
      document.body.append(probe);
      const easeOut = getComputedStyle(probe).animationTimingFunction;
      probe.remove();
      return {
        name: css.animationName,
        ms: parseFloat(css.animationDuration) * 1000,
        sharedEasing: css.animationTimingFunction === easeOut,
        // how far the running keyframes move it, in px: the largest y offset
        // of any keyframe's translate, as the browser resolves it
        risePx: Math.max(
          0,
          ...el.getAnimations().flatMap((a) =>
            a.effect instanceof KeyframeEffect
              ? a.effect.getKeyframes().map((k) => {
                  const y = String(k.translate ?? "").split(" ")[1] ?? "";
                  const yProbe = document.createElement("i");
                  yProbe.style.translate = `0 ${y || "0"}`;
                  document.body.append(yProbe);
                  const px = getComputedStyle(yProbe).translate.split(" ")[1];
                  yProbe.remove();
                  return Math.abs(parseFloat(px ?? "0"));
                })
              : [],
          ),
        ),
        travels: el
          .getAnimations()
          .some((a) =>
            a.effect instanceof KeyframeEffect
              ? a.effect.getKeyframes().some((k) => k.translate || k.transform)
              : false,
          ),
      };
    });

test("state changes fade and rise in; the drift idles behind and holds while hidden", async ({
  page,
}) => {
  const f: Fakes = {
    spoken: [],
    writes: [],
    heard: [],
    rambleStream: [],
    hold: ITEM,
  };
  await fake(page, f);
  await page.goto("/");
  await expect(page.getByText(T0)).toBeVisible();

  // The drift: a few faint motes, one declared ambient region, looping slowly.
  const drift = page.locator('.ms-drift[data-motion="ambient"]');
  await expect(drift).toHaveAttribute("aria-hidden", "true");
  const motes = await drift.locator(".ms-mote").evaluateAll((els) =>
    els.map((el) => {
      const css = getComputedStyle(el);
      return {
        opacity: parseFloat(css.opacity),
        loops: css.animationIterationCount,
        ms: parseFloat(css.animationDuration) * 1000,
        state: css.animationPlayState,
      };
    }),
  );
  expect(motes.length).toBeGreaterThanOrEqual(3);
  expect(motes.length).toBeLessThanOrEqual(10);
  for (const m of motes) {
    expect(m.opacity).toBeLessThan(0.1);
    expect(m.loops).toBe("infinite");
    expect(m.ms).toBeGreaterThanOrEqual(20_000);
    expect(m.state).toBe("running");
  }

  // A hidden tab holds the motes still; back in view, they go on.
  const setHidden = (hidden: boolean) =>
    page.evaluate((hidden) => {
      Object.defineProperty(document, "hidden", {
        configurable: true,
        get: () => hidden,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  const playState = () =>
    drift
      .locator(".ms-mote")
      .first()
      .evaluate((el) => getComputedStyle(el).animationPlayState);
  await setHidden(true);
  await expect.poll(playState).toBe("paused");
  await setHidden(false);
  await expect.poll(playState).toBe("running");

  // The update: its lines arrive, and only the one being spoken is bright.
  await page.keyboard.press("u");
  const playing = page.locator('li[aria-current="true"]');
  await expect(playing).toContainText("radar: PR 14");
  expect((await arrival(page, ".ms-item")).name).toBe("ms-arrive");
  expect((await arrival(page, ".ms-said")).name).toBe("ms-arrive");
  const dims = await page.locator(".ms-item").evaluateAll((els) =>
    els.map((el) => ({
      current: el.getAttribute("aria-current") === "true",
      color: getComputedStyle(el).color,
      fades: getComputedStyle(el).transitionProperty.includes("color"),
      fadeMs: parseFloat(getComputedStyle(el).transitionDuration) * 1000,
    })),
  );
  expect(dims.filter((d) => d.current)).toHaveLength(1);
  expect(dims.every((d) => d.fades && d.fadeMs === 300)).toBe(true);
  const bright = dims.find((d) => d.current)!.color;
  expect(dims.filter((d) => d.color === bright)).toHaveLength(1);
  await page.keyboard.press("Escape");

  // The status line rises in on each change, on the shared curve.
  await page.keyboard.press("Space");
  await expect(page.getByRole("status")).toContainText("Listening");
  const state = await arrival(page, ".ms-state");
  expect(state.name).toBe("ms-arrive");
  expect(state.ms).toBeGreaterThanOrEqual(300);
  expect(state.ms).toBeLessThanOrEqual(500);
  expect(state.sharedEasing).toBe(true);
  expect(state.risePx).toBeGreaterThanOrEqual(8);
  expect(state.risePx).toBeLessThanOrEqual(12);
  await page.keyboard.press("Escape");
});

test("reduced motion: changes cross-fade in place and the drift is gone", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const f: Fakes = { spoken: [], writes: [], heard: [], rambleStream: [] };
  await fake(page, f);
  await page.goto("/");
  await expect(page.getByText(T0)).toBeVisible();
  await expect(page.locator(".ms-drift")).toBeHidden();

  await page.keyboard.press("Space");
  await expect(page.getByRole("status")).toContainText("Listening");
  const state = await arrival(page, ".ms-state");
  expect(state.name).toBe("ms-appear"); // opacity only: nothing travels
  expect(state.ms).toBeGreaterThan(0);
  expect(state.travels).toBe(false);
});

test("drafts kept from last time arrive one after another", async ({
  page,
}) => {
  const f: Fakes = { spoken: [], writes: [], heard: [], rambleStream: [] };
  await fake(page, f);
  await page.route("**/api/rambles", (r) => r.fulfill({ json: { ramble } }));
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Ready to file" }),
  ).toBeVisible();
  const cards = await page.locator(".ms-draft").evaluateAll((els) =>
    els.map((el) => {
      const css = getComputedStyle(el);
      return {
        name: css.animationName,
        delay: parseFloat(css.animationDelay),
      };
    }),
  );
  expect(cards.map((c) => c.name)).toEqual(["ms-arrive", "ms-arrive"]);
  expect(cards[1]!.delay).toBeGreaterThan(cards[0]!.delay);
  expect((await arrival(page, ".ms-review-title")).name).toBe("ms-arrive");
});

const apart = (a: Box, b: Box) =>
  a.x + a.width <= b.x ||
  b.x + b.width <= a.x ||
  a.y + a.height <= b.y ||
  b.y + b.height <= a.y;
const box = async (locator: Locator) => (await locator.boundingBox())!;
/** The voice visual's button, and the two buttons under it as one box. */
const visualOf = (page: Page) =>
  box(page.getByRole("button", { name: /^Voice visual/ }));
async function controlsOf(page: Page): Promise<Box> {
  const start = await box(
    page.getByRole("button", { name: /^Start a ramble/ }),
  );
  // it reads Stop while the update plays
  const play = await box(
    page.getByRole("button", { name: /^(Play update|Stop) U$/ }),
  );
  const x = Math.min(start.x, play.x);
  const y = Math.min(start.y, play.y);
  return {
    x,
    y,
    width: Math.max(start.x + start.width, play.x + play.width) - x,
    height: Math.max(start.y + start.height, play.y + play.height) - y,
  };
}
/** Nothing the screen arranges round the visual overlaps it: the count line's header,
 *  the repo strip's footer and the controls (the stage hologram is meant to sit on it). */
async function clearOfTheVisual(page: Page) {
  const visual = await visualOf(page);
  for (const other of [
    await box(page.getByRole("banner")),
    await box(page.getByRole("contentinfo")),
    await controlsOf(page),
  ])
    expect(apart(visual, other)).toBe(true);
  return visual;
}

test("the voice visual leads at the centre, and nothing can pause it", async ({
  page,
}) => {
  const f: Fakes = {
    spoken: [],
    writes: [],
    heard: [],
    rambleStream: [],
    hold: ITEM,
  };
  await fake(page, f);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByText(T0)).toBeVisible();

  // Always on: no pause control, and the drift keeps running.
  await expect(page.getByRole("button", { name: /pause/i })).toHaveCount(0);
  await expect(page.locator("[data-motion-toggle]")).toHaveCount(0);
  await expect(page.locator(".ms-mote").first()).toHaveCSS(
    "animation-play-state",
    "running",
  );

  // Centred on the screen, far bigger than the 520px still it used to be, with the
  // controls centred under it.
  const visual = await clearOfTheVisual(page);
  const controls = await controlsOf(page);
  expect(visual.width).toBeGreaterThanOrEqual(1.5 * 520);
  expect(Math.abs(visual.x + visual.width / 2 - 720)).toBeLessThan(4);
  expect(visual.y + visual.height).toBeLessThanOrEqual(controls.y);
  expect(
    Math.abs(controls.x + controls.width / 2 - (visual.x + visual.width / 2)),
  ).toBeLessThan(4);
  expect(controls.y + controls.height).toBeLessThanOrEqual(900);

  // The update on the right while it plays: clear of the visual, and smaller.
  await page.keyboard.press("u");
  const updatePanel = page.getByRole("region", { name: "Update" });
  await expect(updatePanel).toBeVisible();
  const playing = await clearOfTheVisual(page);
  const update = await box(updatePanel);
  expect(apart(playing, update)).toBe(true);
  expect(playing.width).toBeGreaterThan(update.width);
  await page.keyboard.press("Escape");

  // With drafts on the right it keeps the middle of what's left, clear of the panel,
  // and stays the largest thing on the screen.
  await page.route("**/api/rambles", (r) => r.fulfill({ json: { ramble } }));
  await page.reload();
  const drafts = page.getByRole("region", { name: "Ready to file" });
  await expect(drafts).toBeVisible();
  const beside = await clearOfTheVisual(page);
  const panel = await box(drafts);
  expect(apart(beside, panel)).toBe(true);
  expect(beside.width).toBeGreaterThan(panel.width);
  expect(beside.width).toBeGreaterThanOrEqual(1.4 * 520);

  // At the screenshot size the drafts go under it, so it can take the column.
  await page.setViewportSize({ width: 1061, height: 1787 });
  const tall = await clearOfTheVisual(page);
  const actions = await controlsOf(page);
  expect(tall.width).toBeGreaterThanOrEqual(2 * 364);
  expect(tall.y + tall.height).toBeLessThanOrEqual(actions.y);
  expect(actions.y + actions.height).toBeLessThanOrEqual((await box(drafts)).y);
});

test("Redo from the keyboard: the redone card arrives and focus comes back to its Redo", async ({
  playwright,
  baseURL,
}, testInfo) => {
  const { page, browser, loudest } = await loudMicPage(
    playwright,
    baseURL,
    testInfo,
  );
  try {
    const f: Fakes = {
      spoken: [],
      writes: [],
      heard: ["make it shorter"],
      rambleStream: [],
    };
    await fake(page, f);
    const redone = {
      ...ramble,
      drafts: [draft("me/airmouse", "Smooth the cursor"), ramble.drafts[1]],
    };
    await page.route("**/api/rambles", (r) => {
      if (r.request().method() === "GET")
        return r.fulfill({ json: { ramble } });
      f.writes.push({
        ramble: field(r.request(), "text"),
      });
      return r.fulfill({ json: { say: READ_BACK, ramble: redone } });
    });
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: "Ready to file" }),
    ).toBeVisible();
    const kept = page.locator(".ms-draft").nth(1);
    await kept.evaluate((el) => el.setAttribute("data-kept", ""));

    await page.getByRole("button", { name: "Redo draft 1" }).focus();
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("button", { name: /Stop listening/ }),
    ).toBeVisible();
    // the tone has reached the microphone, well above "barely heard"
    await expect
      .poll(loudest, { message: "the microphone never heard the tone" })
      .toBeGreaterThan(0.05);
    await page.keyboard.press("Space"); // done talking

    await expect(
      page.getByText("Smooth the cursor", { exact: true }),
    ).toBeVisible();
    expect(f.writes).toContainEqual({ ramble: "redo 1: make it shorter" });
    // the other card was kept, not mounted again
    await expect(page.locator(".ms-draft").nth(1)).toHaveAttribute(
      "data-kept",
      "",
    );
    // Ramble reads the drafts back and waits; once the owner stops, focus
    // comes back to Redo draft 1, on the new card.
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("button", { name: "Redo draft 1" }),
    ).toBeFocused();
  } finally {
    await browser.close();
  }
});

test("Drop from the keyboard: focus doesn't land on the next draft's Drop", async ({
  page,
}) => {
  const f: Fakes = { spoken: [], writes: [], heard: [], rambleStream: [] };
  await fake(page, f);
  await page.route("**/api/rambles", (r) =>
    r.request().method() === "GET"
      ? r.fulfill({ json: { ramble } })
      : r.fallback(),
  );
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Ready to file" }),
  ).toBeVisible();

  const count = page
    .getByRole("region", { name: "Ready to file" })
    .getByText(/^\d+ drafts?$/);
  await expect(count).toHaveText("2 drafts");
  await count.evaluate((el) => el.setAttribute("data-before", ""));

  await page.getByRole("button", { name: "Drop draft 1" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Dropped draft 1.")).toBeVisible();
  await expect(page.locator(".ms-draft")).toHaveCount(1);
  // the count changed, so its label is a new node and arrives again
  await expect(count).toHaveText("1 draft");
  await expect(count).not.toHaveAttribute("data-before", "");
  // Once "Dropped" is said, focus goes to Start a ramble, not to the Drop
  // button that now belongs to the draft that was second.
  await expect(
    page.getByRole("button", { name: "Start a ramble" }),
  ).toBeFocused();

  // A second Enter starts a ramble; it doesn't drop the draft that is left.
  await page.keyboard.press("Enter");
  expect(f.writes).toEqual([{ ramble: "drop 1" }]);
  await expect(page.getByText("Slow the sweep down")).toBeVisible();
});
