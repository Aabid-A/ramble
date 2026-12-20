// The main screen end to end: the real page and its audio in Chromium, a fake
// microphone, and the routes faked where they would call gh, whisper, `say` and
// the model. Each test records what Ramble spoke and what it asked GitHub to do.
import { expect, test, type Page, type Route } from "@playwright/test";

import { wav } from "./wav";

const T0 = "Since 07:40 yesterday: 1 need you, 0 in flight, 0 done.";
const ITEM = "1. radar: PR 14, 'Sweep', is waiting for your review.";
const END = "That's everything since 07:40 yesterday.";
const READ_BACK = "2 drafts: 1 for airmouse, 1 for radar. File them?";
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
};

async function fake(page: Page, f: Fakes) {
  const json = (route: Route, body: unknown) => route.fulfill({ json: body });
  await page.route("**/api/repos**", (r) => json(r, { repos }));
  await page.route("**/api/update", (r) => json(r, update));
  await page.route("**/api/update/heard", (r) => {
    f.writes.push({ heard: r.request().postDataJSON() });
    return r.fulfill({ status: 204 });
  });
  await page.route("**/api/speech", (r) => {
    const sentence = (r.request().postDataJSON() as { sentence: string })
      .sentence;
    f.spoken.push(sentence);
    if (sentence === f.hold) return; // never answered: Space stops it
    return r.fulfill({ body: wav(), contentType: "audio/wav" });
  });
  await page.route("**/api/transcribe**", (r) =>
    r.request().method() === "DELETE"
      ? r.fulfill({ status: 204 })
      : json(r, { audioId: "a2", text: f.heard.shift() ?? "" }),
  );
  await page.route("**/api/rambles", (r) => {
    const req = r.request();
    if (req.method() === "GET") return json(r, { ramble: null });
    if (req.headers()["content-type"]?.startsWith("application/json")) {
      const { text } = req.postDataJSON() as { text: string };
      f.writes.push({ ramble: text });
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
  await page.route("**/api/commands", (r) => {
    const { text } = r.request().postDataJSON() as { text: string };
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
    const body = r.request().postDataJSON() as { step: string };
    if (body.step === "prepare") {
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
    f.writes.push({ reply: body });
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

  // The next Space answers the same question; it is not a new ramble.
  await page.keyboard.press("Space");
  await expect(
    page.getByRole("link", { name: "airmouse #31" }),
  ).toHaveAttribute("href", "https://github.com/me/x/issues/31");
  expect(f.writes).toEqual([{ ramble: "mumble" }, { ramble: "yes" }]);
});

test("play update, revise, yes: Sent, and the update ends", async ({
  page,
}) => {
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
      req.url().endsWith("/api/replies") &&
      (req.postDataJSON() as { step: string }).step === "prepare",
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
      const body = r.request().postDataJSON() as {
        action: string;
        repo: string;
      };
      posted.push(body);
      const row = state.find((x) => x.fullName === body.repo);
      if (row && body.action === "mute") row.muted = true;
      if (row && body.action === "watch") row.muted = false;
      if (row && body.action === "focus") row.focused = !row.focused;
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
