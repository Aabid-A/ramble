// Chromium flags every e2e browser shares: a fake microphone the page may use
// without a prompt, and audio that plays without a click first. The microphone
// plays a loud tone: Chromium's own beep is too quiet and too sparse to be heard.
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { tone } from "./wav";

// not under outputDir, which Playwright empties as a run starts
const dir = join(__dirname, "../../.artifacts");
const mic = join(dir, "e2e-mic.wav");
mkdirSync(dir, { recursive: true });
// each worker writes it: rename, so no browser reads half a file
writeFileSync(`${mic}.${process.pid}`, tone());
renameSync(`${mic}.${process.pid}`, mic);

export const fakeMediaArgs = [
  "--use-fake-ui-for-media-stream",
  "--use-fake-device-for-media-stream",
  `--use-file-for-fake-audio-capture=${mic}`,
  "--autoplay-policy=no-user-gesture-required",
];
