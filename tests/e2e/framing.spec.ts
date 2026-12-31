// No other site may show Ramble in a frame: a click there could press Ramble's
// own buttons, and the request guard would count it as Ramble's.
import { createServer } from "node:http";

import { expect, test } from "@playwright/test";

test("every page sends the header that forbids framing", async ({
  request,
}) => {
  for (const path of ["/", "/how-it-works/repo-matching", "/no-such-page"]) {
    const response = await request.get(path);
    expect(response.headers()["content-security-policy"], path).toBe(
      "frame-ancestors 'none'",
    );
  }
});

test("the browser refuses to show Ramble in another site's frame", async ({
  page,
  baseURL,
}) => {
  // 127.0.0.1 is another site to a browser than localhost. A real server, on
  // this machine, so no browser rule about public pages reaching localhost
  // can be what stops the frame.
  const otherSite = createServer((_, response) => {
    response.setHeader("content-type", "text/html");
    response.end(`<iframe src="${baseURL}/"></iframe>`);
  });
  await new Promise<void>((done) => otherSite.listen(0, "127.0.0.1", done));
  const messages: string[] = [];
  page.on("console", (message) => messages.push(message.text()));

  try {
    const address = otherSite.address();
    if (address === null || typeof address === "string") {
      throw new Error("the other site has no port");
    }
    // waits for the frame too, shown or refused
    await page.goto(`http://127.0.0.1:${address.port}/`);

    // soft, so a failure also says whether the browser gave the header as why
    await expect
      .soft(page.frameLocator("iframe").getByRole("heading", { level: 1 }))
      .toHaveCount(0);
    await expect
      .poll(() => messages.join("\n"))
      .toContain("frame-ancestors 'none'");
  } finally {
    otherSite.closeAllConnections();
    otherSite.close();
  }
});
