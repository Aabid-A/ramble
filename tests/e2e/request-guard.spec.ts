// What reaches an /api handler through the built app: nothing another website
// asks for, and all of a ramble's audio up to the cap.
import { stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, test, type APIRequestContext } from "@playwright/test";

import { maxAudioBytes } from "../../src/lib/transcription";

const audioType = { "content-type": "audio/webm" };

test("a page on another site can't read the API, and Ramble's own page can", async ({
  page,
  baseURL,
}) => {
  const own = new URL("/api/repos", baseURL).href;
  const statusOfFetch = async () => {
    const response = page.waitForResponse(own);
    await page.evaluate((url) => fetch(url, { mode: "no-cors" }), own);
    return (await response).status();
  };

  await page.goto("/");
  expect(await statusOfFetch()).toBe(200);

  // 127.0.0.1 is another site to a browser than localhost
  const other = new URL(baseURL!);
  other.hostname = "127.0.0.1";
  await page.goto(other.href);
  expect(await statusOfFetch()).toBe(403);
});

/** Uploads silence that can't be transcribed and returns the size Ramble kept. */
async function keptSize(request: APIRequestContext, bytes: number) {
  const response = await request.post("/api/transcribe", {
    headers: audioType,
    data: Buffer.alloc(bytes),
  });
  const { audioId } = await response.json();
  expect(audioId, `${bytes} bytes were not kept`).toBeTruthy();
  // the server keeps audio under the temp folder it shares with this test
  const { size } = await stat(join(tmpdir(), "ramble-audio", audioId));
  await request.delete(`/api/transcribe?id=${audioId}`);
  return size;
}

test("audio up to the cap reaches the handler whole", async ({ request }) => {
  for (const bytes of [12 * 1024 * 1024, maxAudioBytes]) {
    expect(await keptSize(request, bytes)).toBe(bytes);
  }
});

test("audio over the cap is refused as too large", async ({ request }) => {
  // one byte over, and past what the proxy buffers
  for (const bytes of [maxAudioBytes + 1, maxAudioBytes + 5 * 1024 * 1024]) {
    const data = Buffer.alloc(bytes);
    const transcribed = await request.post("/api/transcribe", {
      headers: audioType,
      data,
    });
    expect(transcribed.status()).toBe(413);
    expect((await transcribed.json()).message).toMatch(/too large/);

    const rambled = await request.post("/api/rambles", {
      headers: audioType,
      data,
    });
    expect(rambled.status()).toBe(400);
    expect((await rambled.json()).error).toMatch(/too large/);
  }
});
