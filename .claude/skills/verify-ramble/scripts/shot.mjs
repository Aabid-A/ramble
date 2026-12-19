// Drive the real page headless: open a route, save a screenshot and the visible text.
// usage: node shot.mjs <task-slug> <name> [route=/] [width=1280]
// writes .artifacts/<task>/<name>.png and <name>.txt
import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";

const [task, name, route = "/", width = "1280"] = process.argv.slice(2);
if (!task || !name) { console.error("usage: node shot.mjs <task> <name> [route] [width]"); process.exit(2); }
const env = Object.fromEntries(readFileSync(`.artifacts/${task}/run.env`, "utf8").trim().split("\n").map((l) => l.split(/=(.*)/s).slice(0, 2)));
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: Number(width), height: 800 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const res = await page.goto(env.URL + route);
  await page.getByRole("heading", { level: 1 }).waitFor();
  await page.screenshot({ path: `${env.DIR}/${name}.png`, fullPage: true });
  writeFileSync(`${env.DIR}/${name}.txt`, `status ${res.status()}\nconsole errors: ${errors.length}\n${errors.join("\n")}\n---\n${await page.locator("main").innerText()}\n`);
  console.log(`saved ${env.DIR}/${name}.png and .txt (status ${res.status()}, ${errors.length} console errors)`);
} finally { await browser.close(); }
