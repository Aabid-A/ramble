import { describe, expect, it } from "vitest";

import { config, proxy } from "../proxy";
import { refusal } from "./request-guard";

const check = (method: string, headers: Record<string, string>) =>
  refusal(new Request("http://127.0.0.1:3000/api/mic", { method, headers }));

const own = { host: "localhost:3000" };

describe("refusal", () => {
  it.each([
    "localhost",
    "localhost:3000",
    "LOCALHOST:3000",
    "127.0.0.1",
    "127.0.0.1:4173",
    "[::1]",
    "[::1]:3000",
  ])("allows the loopback host %s", (host) => {
    expect(check("GET", { host })).toBeNull();
  });

  it.each([
    "example.com",
    "192.168.1.20:3000",
    "0.0.0.0:3000",
    "localhost.example.com",
    "127.0.0.1.example.com:3000",
    "evil@localhost",
    "localhost:3000/x",
    "::1",
    "",
  ])("refuses a read for the host %j", (host) => {
    expect(check("GET", { host })).toMatch(/localhost/);
  });

  it("refuses a request with no host", () => {
    expect(check("GET", {})).not.toBeNull();
  });

  it.each([
    ["localhost:3000", "http://localhost:3000"],
    ["127.0.0.1:3000", "http://127.0.0.1:3000"],
    ["[::1]:3000", "http://[::1]:3000"],
    ["localhost:3000", "https://localhost:3000"],
  ])("allows a change for %s from %s", (host, origin) => {
    expect(check("POST", { host, origin })).toBeNull();
  });

  it("allows a change with no origin, which no browser sends across sites", () => {
    expect(check("POST", own)).toBeNull();
  });

  it.each([
    "http://example.com",
    "http://localhost:8080",
    "http://127.0.0.1:3000",
    "http://localhost.example.com:3000",
    "null",
  ])("refuses a change from %s", (origin) => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) {
      expect(check(method, { ...own, origin })).not.toBeNull();
    }
  });

  it.each(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"])(
    "refuses a cross-site %s",
    (method) => {
      const headers = { ...own, "sec-fetch-site": "cross-site" };
      expect(check(method, headers)).not.toBeNull();
    },
  );

  it.each(["same-origin", "same-site", "none"])(
    "allows a read the browser marks %s",
    (site) => {
      for (const host of ["localhost:3000", "127.0.0.1:3000"]) {
        expect(check("GET", { host, "sec-fetch-site": site })).toBeNull();
      }
    },
  );

  it("allows reads from another origin", () => {
    for (const method of ["GET", "HEAD"]) {
      expect(
        check(method, { ...own, origin: "http://example.com" }),
      ).toBeNull();
    }
  });
});

describe("proxy", () => {
  it("covers every API route", () => {
    expect(config.matcher).toBe("/api/:path*");
  });

  it("answers 403 to a refused request and passes an allowed one on", async () => {
    const request = (host: string) =>
      new Request("http://localhost:3000/api/mic", { headers: { host } });

    const refused = proxy(request("example.com"));
    expect(refused.status).toBe(403);
    expect(await refused.json()).toHaveProperty("error");

    expect(
      proxy(request("localhost:3000")).headers.get("x-middleware-next"),
    ).toBe("1");
  });
});
