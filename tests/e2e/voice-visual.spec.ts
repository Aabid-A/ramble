// The voice visual end to end: the real page in Chromium with a scripted microphone
// and scripted speech, so the voice's loudness is set by the test. Covers what unit
// tests can't: the live ring handing its place back to the still when motion stops
// mid-session, and the still following Ramble's own speech.
import { expect, test, type Page, type Route } from "@playwright/test";

declare global {
  interface Window {
    __mic: { level(rms: number): void };
  }
}

/** A 220 Hz tone whose RMS the test sets; it stands in for the microphone. */
async function scriptedMic(page: Page) {
  await page.addInitScript(() => {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    osc.frequency.value = 220;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const dest = ctx.createMediaStreamDestination();
    osc.connect(gain).connect(dest);
    osc.start();
    window.__mic = {
      level: (rms) => {
        gain.gain.cancelScheduledValues(0);
        gain.gain.setValueAtTime(rms * Math.SQRT2, ctx.currentTime);
      },
    };
    navigator.mediaDevices.getUserMedia = async () => {
      await ctx.resume();
      return dest.stream;
    };
  });
}

const HISS = 0.0004;
const SHOUT = 0.3;
const mic = (page: Page, rms: number) =>
  page.evaluate((r) => window.__mic.level(r), rms);

/** The still's brightness cue, 0..1, as VoiceVisual sets it. */
const glow = (page: Page) =>
  page
    .locator(".vv-host")
    .evaluate((el) => Number(el.style.getPropertyValue("--vv-glow") || 0));

/** Synthesised speech as `say` sends it: 3 s of syllables (a 220 Hz tone, 180 ms on,
 *  120 ms off) with exact digital silence between them. 8-bit mono, 8 kHz. */
function syllablesWav(): Buffer {
  const rate = 8000;
  const samples = rate * 3;
  const b = Buffer.alloc(44 + samples, 128); // 128 is 0 in 8-bit WAV
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + samples, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate, 28);
  b.writeUInt16LE(1, 32);
  b.writeUInt16LE(8, 34);
  b.write("data", 36);
  b.writeUInt32LE(samples, 40);
  for (let i = 0; i < samples; i++) {
    const on = (i / rate) % 0.3 < 0.18;
    if (on)
      b[44 + i] =
        128 + Math.round(6 * Math.sin((2 * Math.PI * 220 * i) / rate));
  }
  return b;
}

/** Fakes the routes the main screen calls; `speech` answers Ramble's sentences. */
async function fakeRoutes(page: Page, speech: (r: Route) => unknown) {
  const json = (body: unknown) => ({ json: body });
  await page.route("**/api/repos**", (r) =>
    r.fulfill(
      json({
        repos: [
          {
            fullName: "me/radar",
            name: "radar",
            focused: true,
            checkError: null,
          },
        ],
      }),
    ),
  );
  await page.route("**/api/update", (r) =>
    r.fulfill(
      json({
        since: "2026-12-19T07:40:00Z",
        until: "2026-12-20T09:00:00Z",
        countLine: "Nothing new.",
        sentences: ["Nothing new."],
        short: true,
        items: [],
        unchecked: [],
      }),
    ),
  );
  await page.route("**/api/update/heard", (r) => r.fulfill({ status: 204 }));
  await page.route("**/api/speech", speech);
  await page.route("**/api/rambles", (r) => r.fulfill(json({ ramble: null })));
}

/** Opens the page with nothing to play and starts listening, in a quiet room. */
async function listening(page: Page) {
  await scriptedMic(page);
  await fakeRoutes(page, () => {}); // never answered: Space stops it
  await page.goto("/");
  await expect(page.getByText("Nothing new.").first()).toBeVisible();
  await mic(page, HISS);
  const ring = page.getByRole("button", {
    name: /Voice visual/,
    pressed: true,
  });
  // the update starts speaking on open and its audio never arrives: Space stops it
  await expect(async () => {
    if (!(await ring.isVisible())) await page.keyboard.press("Space");
    await expect(ring).toBeVisible({ timeout: 500 });
  }).toPass();
}

/** The still's brightness follows the voice up and back down. */
async function stillFollowsTheVoice(page: Page) {
  await mic(page, SHOUT);
  await expect.poll(() => glow(page)).toBeGreaterThan(0.5);
  await mic(page, HISS);
  await expect.poll(() => glow(page)).toBeLessThan(0.1);
}

test("Pause motion mid-session hands the place to the still, which follows the voice", async ({
  page,
}) => {
  await listening(page);
  const host = page.locator(".vv-host");
  await expect(host).toHaveAttribute("data-scene-ready", "");

  await page.getByRole("button", { name: "Pause motion" }).click();
  await expect(host).not.toHaveAttribute("data-scene-ready");
  await expect(host.locator("img")).toHaveCSS("opacity", "1");
  await stillFollowsTheVoice(page);

  await page.getByRole("button", { name: "Pause motion" }).click();
  await expect(host).toHaveAttribute("data-scene-ready", "");
});

test("reduced motion turned on mid-session hands the place to the still, which follows the voice", async ({
  page,
}) => {
  await listening(page);
  const host = page.locator(".vv-host");
  await expect(host).toHaveAttribute("data-scene-ready", "");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(host).not.toHaveAttribute("data-scene-ready");
  await expect(host.locator("img")).toHaveCSS("opacity", "1");
  await stillFollowsTheVoice(page);

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(host).toHaveAttribute("data-scene-ready", "");
});

test("under reduced motion the still follows Ramble's own speech, gaps and all", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await fakeRoutes(page, (r) =>
    r.fulfill({ body: syllablesWav(), contentType: "audio/wav" }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: /Play update/ }).click();
  await expect(page.locator('.vv[data-state="speaking"]')).toBeVisible();
  await expect(page.locator(".vv-host")).not.toHaveAttribute(
    "data-scene-ready",
  );
  // sampled every frame while the update speaks: syllables brighten it, gaps let it go
  const seen = await page.evaluate(
    () =>
      new Promise<number[]>((done) => {
        const host = document.querySelector<HTMLElement>(".vv-host")!;
        const out: number[] = [];
        const t0 = performance.now();
        const tick = (now: number) => {
          out.push(Number(host.style.getPropertyValue("--vv-glow") || 0));
          if (now - t0 < 1500) requestAnimationFrame(tick);
          else done(out);
        };
        requestAnimationFrame(tick);
      }),
  );
  const peak = Math.max(...seen);
  expect(peak).toBeGreaterThan(0.5);
  // a 120 ms gap lets the eased glow fall most of the way, not all of it
  expect(Math.min(...seen.slice(seen.length / 3))).toBeLessThan(peak - 0.4);
});
