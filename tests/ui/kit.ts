// Shared by the UI specs. Factory-owned: settings go in ui.config.json; budgets default to
// tests/ui/budgets.json and a project overrides single values under "budgets" in ui.config.json.
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { expect, test as base, type BrowserContext, type Page, type Response } from '@playwright/test';

const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const merge = (defaults: any, mine: any): any =>
  mine && typeof mine === 'object' && !Array.isArray(mine)
    ? Object.fromEntries([...new Set([...Object.keys(defaults ?? {}), ...Object.keys(mine)])].map((k) => [k, k in mine ? merge(defaults?.[k], mine[k]) : defaults[k]]))
    : mine ?? defaults;

export type Theme = 'light' | 'dark';
export const ui = read('ui.config.json');
export const budgets = merge(read('tests/ui/budgets.json'), ui.budgets ?? {});
/** UI_ROUTES="/a /b" checks other routes than the configured ones (the factory's own self-test uses it). */
export const routes: string[] = process.env.UI_ROUTES ? process.env.UI_ROUTES.split(/\s+/).filter(Boolean) : ui.routes;
export const widths: number[] = ui.widths ?? [375, 768, 1280];
export const themes: Theme[] = ui.themes ?? ['light', 'dark'];
export const phone = widths[0];
export const desktop = widths[widths.length - 1];
/** Selectors the checks leave alone (third-party embeds). Every entry is a decision: name it in the PR. */
export const ignore: string = (ui.ignore ?? []).join(', ');
export const slug = (route: string) => route.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'home';
export const round = (n: number) => (Math.abs(n) >= 100 ? Math.round(n) : Math.round(n * 100) / 100);

type Row = { name: string; value: number; budget: number; unit: string };
/** Compare a number with its budget. Soft, so one run reports every miss; the report lists them all. */
export type Measure = (name: string, value: number, budget: number, fix: string, unit?: string) => void;

export const test = base.extend<{ measure: Measure; pixels: Pixels }>({
  page: async ({ page }, use) => {
    await page.addInitScript({ path: 'tests/ui/probe.js' });
    await use(page);
  },
  measure: async ({}, use, info) => {
    const rows: Row[] = [];
    await use((name, value, budget, fix, unit = '') => {
      rows.push({ name, value: round(value), budget, unit });
      expect.soft(value, `${name}: ${round(value)}${unit}, budget ${budget}${unit}. ${fix}`).toBeLessThanOrEqual(budget);
    });
    if (rows.length) await info.attach('ui-metrics', { body: JSON.stringify(rows), contentType: 'application/json' });
  },
  pixels: async ({ context }, use) => {
    const pixels = new Pixels(context);
    await use(pixels);
    await pixels.close();
  },
});
export { expect };

/** Load a route and wait until it is quiet: network idle, fonts in, short animations over. */
export async function open(page: Page, route: string, opts: { width?: number; height?: number; theme?: Theme; motion?: 'reduce' | 'no-preference' } = {}) {
  await page.setViewportSize({ width: opts.width ?? desktop, height: opts.height ?? 900 });
  await page.emulateMedia({ colorScheme: opts.theme ?? 'light', reducedMotion: opts.motion ?? 'no-preference' });
  await page.goto(route, { waitUntil: 'load' });
  await quiet(page);
}

export async function quiet(page: Page) {
  // a page that polls or streams is never idle, so this wait is bounded
  await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
  await page.evaluate(async () => {
    await document.fonts.ready;
    // looping animations never finish, so wait only for the ones that end, and not for long
    const ending = document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity);
    await Promise.race([Promise.all(ending.map((a) => a.finished.catch(() => {}))), new Promise((done) => setTimeout(done, 2000))]);
  });
}

/** Scroll positions one screen apart that cover the page (at most 8). */
export async function stops(page: Page): Promise<number[]> {
  return page.evaluate(() => {
    const max = Math.max(0, document.documentElement.scrollHeight - innerHeight);
    const n = Math.min(8, Math.ceil(max / innerHeight) + 1);
    return [...new Set(Array.from({ length: n }, (_, i) => (n === 1 ? 0 : Math.round((max * i) / (n - 1)))))];
  });
}
export const scrollTo = (page: Page, top: number) => page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), top);
/** Two frames: long enough for a style change to reach the screen. */
export const frames = (page: Page) => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
export const snap = (page: Page, clip?: Box) => page.screenshot({ scale: 'css', caret: 'hide', clip });

// ---------------------------------------------------------------- pixels

export type Box = { x: number; y: number; width: number; height: number };
export type Region = Box & { who: string; role: string };
type Motion = { moving: number[]; stray: { x: number; y: number }[] };

/** Compares screenshots inside a blank helper page, so the kit needs no image library. */
export class Pixels {
  private helper?: Page;
  constructor(private context: BrowserContext) {}

  private async run<T>(work: (arg: any) => Promise<T>, arg: Record<string, unknown>): Promise<T> {
    if (!this.helper) {
      this.helper = await this.context.newPage();
      await this.helper.evaluate(() => {
        (window as any).decode = async (png: string) => {
          const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))], { type: 'image/png' }));
          const g = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d', { willReadFrequently: true })!;
          g.drawImage(bitmap, 0, 0);
          return g.getImageData(0, 0, bitmap.width, bitmap.height);
        };
      });
    }
    return this.helper.evaluate(work, arg);
  }

  /** What changed between two screenshots: which regions (by index), and where outside them. */
  motion(a: Buffer, b: Buffer, regions: Box[], skip: Box[] = []): Promise<Motion> {
    return this.run(async ({ a, b, regions, skip }) => {
      const decode = (window as any).decode;
      const [A, B] = [await decode(a), await decode(b)];
      const cell = 16, tolerance = 6;
      const w = Math.min(A.width, B.width), h = Math.min(A.height, B.height);
      const cols = Math.ceil(w / cell), rows = Math.ceil(h / cell);
      const hot = new Uint32Array(cols * rows);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * A.width + x) * 4, j = (y * B.width + x) * 4;
          if (Math.abs(A.data[i] - B.data[j]) > tolerance || Math.abs(A.data[i + 1] - B.data[j + 1]) > tolerance || Math.abs(A.data[i + 2] - B.data[j + 2]) > tolerance) {
            hot[((y / cell) | 0) * cols + ((x / cell) | 0)]++;
          }
        }
      }
      const inside = (boxes: any[], x: number, y: number) => boxes.findIndex((r) => x >= r.x - cell && x <= r.x + r.width + cell && y >= r.y - cell && y <= r.y + r.height + cell);
      const counts = regions.map(() => 0);
      for (let c = 0; c < hot.length; c++) {
        if (!hot[c]) continue;
        const x = (c % cols) * cell + cell / 2, y = ((c / cols) | 0) * cell + cell / 2;
        const region = inside(regions, x, y);
        if (inside(skip, x, y) >= 0) hot[c] = 0;
        else if (region >= 0) { counts[region] += hot[c]; hot[c] = 0; }
      }
      // what is left moved outside every declared region: group touching cells, report each group once
      const stray = [];
      for (let start = 0; start < hot.length; start++) {
        if (!hot[start]) continue;
        let pixels = 0, best = start;
        const stack = [start];
        const group = new Set([start]);
        while (stack.length) {
          const c = stack.pop()!;
          pixels += hot[c];
          if (hot[c] > hot[best]) best = c;
          const cx = c % cols, cy = (c / cols) | 0;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const nx = cx + dx, ny = cy + dy, n = ny * cols + nx;
            if (nx >= 0 && ny >= 0 && nx < cols && ny < rows && hot[n] && !group.has(n)) { group.add(n); stack.push(n); }
          }
        }
        if (pixels >= 9) stray.push({ x: (best % cols) * cell + cell / 2, y: ((best / cols) | 0) * cell + cell / 2 });
        for (const c of group) hot[c] = 0;
      }
      return { moving: counts.flatMap((n: number, i: number) => (n >= 9 ? [i] : [])), stray };
    }, { a: a.toString('base64'), b: b.toString('base64'), regions, skip });
  }

  /** How many pixels differ between two screenshots of the same box. */
  changed(a: Buffer, b: Buffer): Promise<number> {
    return this.run(async ({ a, b }) => {
      const decode = (window as any).decode;
      const [A, B] = [await decode(a), await decode(b)];
      if (A.width !== B.width || A.height !== B.height) return A.width * A.height;
      let n = 0;
      for (let i = 0; i < A.data.length; i += 4) {
        if (Math.abs(A.data[i] - B.data[i]) > 6 || Math.abs(A.data[i + 1] - B.data[i + 1]) > 6 || Math.abs(A.data[i + 2] - B.data[i + 2]) > 6) n++;
      }
      return n;
    }, { a: a.toString('base64'), b: b.toString('base64') });
  }

  /** The share of a screenshot taken by its most common colour: close to 1 means an empty box. */
  flatness(a: Buffer): Promise<number> {
    return this.run(async ({ a }) => {
      const A = await (window as any).decode(a);
      const seen = new Map<number, number>();
      for (let i = 0; i < A.data.length; i += 4) {
        const key = ((A.data[i] >> 3) << 10) | ((A.data[i + 1] >> 3) << 5) | (A.data[i + 2] >> 3);
        seen.set(key, (seen.get(key) ?? 0) + 1);
      }
      return Math.max(...seen.values()) / (A.data.length / 4);
    }, { a: a.toString('base64') });
  }

  async close() {
    await this.helper?.close();
  }
}

// ---------------------------------------------------------------- motion

/** The declared motion regions on screen, and the boxes the checks ignore. */
export function declared(page: Page): Promise<{ regions: Region[]; skip: Box[] }> {
  return page.evaluate((ignored) => {
    const box = (el: Element) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; };
    const onScreen = (b: { y: number; width: number; height: number }) => b.width > 0 && b.height > 0 && b.y + b.height > 0 && b.y < innerHeight;
    const regions = [...document.querySelectorAll<HTMLElement>('[data-motion]')]
      .filter((el) => !(ignored && el.closest(ignored)))
      .map((el) => ({ ...box(el), who: (window as any).__ui.describe(el), role: el.dataset.motion ?? '' }))
      .filter(onScreen);
    // not judged: what the project told the checks to ignore, and loading indicators
    const skip = [...document.querySelectorAll([ignored, (window as any).__ui.busy].filter(Boolean).join(', '))].map(box).filter(onScreen);
    return { regions, skip };
  }, ignore);
}

export type Rest = { moving: Region[]; stray: string[] };
/**
 * Wait for the screen to come to rest, then say what still moves on its own.
 * Declared regions may keep moving (unless `still`); everything else has budgets.motion.restAfterMs to stop.
 */
export async function atRest(page: Page, pixels: Pixels, opts: { still?: boolean } = {}): Promise<Rest> {
  const deadline = Date.now() + budgets.motion.restAfterMs;
  let before = await snap(page);
  for (;;) {
    await page.waitForTimeout(400);
    const after = await snap(page);
    const { regions, skip } = await declared(page);
    const { moving, stray } = await pixels.motion(before, after, opts.still ? [] : regions, skip);
    if (!stray.length || Date.now() > deadline) {
      const names = await page.evaluate((points) => {
        const found = new Map<string, string>();
        for (const p of points) {
          const who = (window as any).__ui.describe(document.elementFromPoint(p.x, p.y));
          if (!found.has(who)) found.set(who, `${who} (at ${p.x},${p.y})`);
        }
        return [...found.values()];
      }, stray);
      return { moving: moving.map((i) => regions[i]), stray: names };
    }
    before = after;
  }
}

/** Everything that has animated so far (see probe.js). */
export type Animation = {
  kind: 'animation' | 'transition' | 'script'; who: string; name: string; props: string[]; duration: number; delay: number;
  iterations: number; easings: string[]; scroll: boolean; role: string | null; busy: boolean; control: boolean;
};
export const motionLog = (page: Page): Promise<Animation[]> => page.evaluate((ignored) => (window as any).__ui.motion(ignored), ignore);

export type Scene = {
  who: string; type: string; lost: boolean; host: number; x: number; y: number; cssWidth: number; cssHeight: number; width: number; height: number; inView: boolean;
  draws: number; drawFrames: number; maxDraws: number; maxTris: number; textureMb: number; geometryMb: number;
};
/** One row per WebGL context that has drawn. `reset` starts a new counting window. */
export const scenes = (page: Page, reset = false): Promise<Scene[]> => page.evaluate((r) => (window as any).__ui.scenes(r), reset);

// ---------------------------------------------------------------- controls

export type Control = { n: number; who: string; kind: 'button' | 'link' | 'field' };
export const CONTROLS = 'a[href], button, [role=button], input:not([type=hidden]), select, textarea, summary';
/** Tag the visible, enabled controls so a spec can address each one as [data-ui-n="<n>"]. */
export function controls(page: Page): Promise<Control[]> {
  return page.evaluate(({ selector, ignored }) => {
    const out: { n: number; who: string; kind: 'button' | 'link' | 'field' }[] = [];
    for (const el of document.querySelectorAll<HTMLElement>(selector)) {
      const r = el.getBoundingClientRect();
      const off = r.width < 1 || r.height < 1 || getComputedStyle(el).visibility === 'hidden' || (el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true';
      if (off || (ignored && el.closest(ignored))) continue;
      const label = (el.innerText || el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.getAttribute('name') || '').trim().slice(0, 30);
      const kind = el.matches('a') ? 'link' : el.matches('input:not([type=submit]):not([type=button]):not([type=reset]), select, textarea') ? 'field' : 'button';
      el.setAttribute('data-ui-n', String(out.length));
      out.push({ n: out.length, who: `${el.tagName.toLowerCase()} "${label}"`, kind });
    }
    return out;
  }, { selector: CONTROLS, ignored: ignore });
}

// ---------------------------------------------------------------- weight

export type Kind = 'js' | 'css' | 'font' | 'image' | 'scene' | 'video' | 'other';
type File = { url: string; kind: Kind; mime: string; kb: number };
export type Weights = { kb: Record<Kind | 'total', number>; files: File[] };
const SCENE = /\.(glb|gltf|bin|ktx2|basis|drc|hdr|exr|splat|ply|obj|fbx|usdz)(\?|$)/i;

function kindOf(r: Response): Kind {
  const url = r.url(), type = r.request().resourceType(), mime = r.headers()['content-type'] ?? '';
  if (SCENE.test(url) || mime.startsWith('model/')) return 'scene';
  if (type === 'script' || /javascript|wasm/.test(mime) || /\.wasm(\?|$)/.test(url)) return 'js';
  if (type === 'stylesheet') return 'css';
  if (type === 'font' || /font/.test(mime)) return 'font';
  if (type === 'media' || /^(video|audio)\//.test(mime)) return 'video';
  if (type === 'image' || mime.startsWith('image/')) return 'image';
  return 'other';
}

/**
 * Weigh what the page downloads, each URL once. Text is counted as gzip would deliver it, whatever
 * the preview server does; a video counts whole, because playing it downloads it whole.
 */
export function weigh(page: Page): () => Promise<Weights> {
  const seen = new Map<string, Promise<File>>();
  const own = new URL(ui.serve.url).origin;
  page.on('response', (r) => {
    const url = r.url();
    if (seen.has(url) || !/^https?:/.test(url) || r.status() >= 300) return;
    const kind = kindOf(r);
    const whole = Number(r.headers()['content-range']?.split('/')[1] ?? r.headers()['content-length'] ?? 0);
    const mime = r.headers()['content-type'] ?? '';
    const text = /javascript|css|html|json|svg|xml|text\//.test(mime);
    seen.set(url, (kind === 'video' ? Promise.resolve(whole) : r.body().then((body) => (text ? gzipSync(body).length : body.length)))
      .catch(() => whole)
      .then((bytes) => ({ url: url.startsWith(own) ? url.slice(own.length) : url, kind, mime, kb: bytes / 1024 }))); // another host keeps its name
  });
  return async () => {
    const files = await Promise.all(seen.values());
    const kb = { js: 0, css: 0, font: 0, image: 0, scene: 0, video: 0, other: 0, total: 0 };
    for (const f of files) { kb[f.kind] += f.kb; kb.total += f.kb; }
    return { kb, files: files.sort((a, b) => b.kb - a.kb) };
  };
}
export const heaviest = (w: Weights, kind?: Kind) =>
  w.files.filter((f) => !kind || f.kind === kind).slice(0, 3).map((f) => `${f.url} ${Math.round(f.kb)} KB`).join(', ') || 'nothing';
