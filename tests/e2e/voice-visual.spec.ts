// The voice visual end to end: the real page in Chromium with a scripted microphone,
// so the voice's loudness is set by the test. Covers what unit tests can't: the live
// ring handing its place back to the still when motion stops mid-session.
import { expect, test, type Page } from "@playwright/test";

declare global {
  interface Window {
    __mic: { level(rms: number): void; roomHeard: boolean };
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
    const read = AnalyserNode.prototype.getFloatTimeDomainData;
    AnalyserNode.prototype.getFloatTimeDomainData = function (out) {
      read.call(this, out);
      const rms = Math.hypot(...out) / Math.sqrt(out.length);
      if (rms > 1e-4) window.__mic.roomHeard = true; // quieter teaches it nothing
    };
    window.__mic = {
      roomHeard: false,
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

/** Opens the page with nothing to play and starts listening, in a quiet room. */
async function listening(page: Page) {
  await scriptedMic(page);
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
  await page.route("**/api/speech", () => {}); // never answered: Space stops it
  await page.route("**/api/rambles", (r) => r.fulfill(json({ ramble: null })));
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
  // The level meter takes the first sound it reads as the room: a shout that
  // arrives before the hiss would be taken for silence.
  await expect
    .poll(() => page.evaluate(() => window.__mic.roomHeard), {
      message: "the page never heard the room",
    })
    .toBe(true);
}

/** The still's brightness follows the voice up and back down. */
async function stillFollowsTheVoice(page: Page) {
  await mic(page, SHOUT);
  await expect.poll(() => glow(page)).toBeGreaterThan(0.5);
  await mic(page, HISS);
  await expect.poll(() => glow(page)).toBeLessThan(0.1);
}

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
