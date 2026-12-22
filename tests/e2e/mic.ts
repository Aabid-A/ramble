// A tap has to last until the microphone's audio reaches the page, about half a
// second after it starts: a shorter one is "I barely heard you". These let a
// test wait for that sound instead of sleeping.
import { expect, type Page } from "@playwright/test";

declare global {
  interface Window {
    ear?: AnalyserNode;
  }
}

/** Puts an analyser of the test's own on each microphone the page listens to. Call before `goto`. */
export async function listenIn(page: Page) {
  await page.addInitScript(() => {
    const connect = AudioContext.prototype.createMediaStreamSource;
    AudioContext.prototype.createMediaStreamSource = function (stream) {
      const source = connect.call(this, stream);
      window.ear = this.createAnalyser();
      source.connect(window.ear);
      return source;
    };
    const close = AudioContext.prototype.close;
    AudioContext.prototype.close = function () {
      if (window.ear?.context === this) window.ear = undefined; // that take is over
      return close.call(this);
    };
  });
}

/**
 * Waits until the take in progress has sound in it. Polls from the test, so no
 * sleep is needed; call it while the page's clock runs.
 */
export async function untilHeard(page: Page) {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const { ear } = window;
          if (!ear) return 0;
          const samples = new Uint8Array(ear.fftSize);
          ear.getByteTimeDomainData(samples);
          return Math.max(...samples.map((s) => Math.abs(s - 128)));
        }),
      { message: "the microphone was never heard" },
    )
    .toBeGreaterThan(20);
}
