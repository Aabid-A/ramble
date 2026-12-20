// Chromium flags every e2e browser shares: a fake microphone the page may use
// without a prompt, and audio that plays without a click first.
export const fakeMediaArgs = [
  "--use-fake-ui-for-media-stream",
  "--use-fake-device-for-media-stream",
  "--autoplay-policy=no-user-gesture-required",
];
