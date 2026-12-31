// Ramble's API acts with the owner's `gh` login, so it answers only its own
// page: a loopback `Host` stops DNS rebinding, `Sec-Fetch-Site` stops other
// web sites reading it, and a matching `Origin` stops other pages posting to it.

const loopbackHost = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

/** Why this API request must not reach its handler, or null when it may. */
export function refusal({ method, headers }: Request): string | null {
  const host = headers.get("host")?.toLowerCase() ?? "";
  if (!loopbackHost.test(host)) {
    return "Open Ramble at http://localhost on the Mac it runs on.";
  }
  // Reads count too: `GET /api/repos` calls `gh` and can rewrite the vocabulary.
  // Only browsers send this header, so other clients are unaffected.
  if (headers.get("sec-fetch-site") === "cross-site") {
    return "Ramble doesn't answer other websites.";
  }
  if (method === "GET" || method === "HEAD") return null;
  // Compared with `Host`, not `request.url`, which Next.js builds from the
  // address it listens on. Browsers always name the origin of a change made
  // from another site, so a request without one is not from a web page.
  const origin = headers.get("origin");
  if (
    origin === null ||
    origin === `http://${host}` ||
    origin === `https://${host}`
  ) {
    return null;
  }
  return "Ramble only takes changes from its own page.";
}
