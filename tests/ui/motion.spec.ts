// Motion: one thing leads, everything else comes to rest, transitions are short and cheap,
// and nothing moves for people who asked for stillness.
//
// A region that keeps moving on its own is declared in the markup, on the smallest element that holds it:
//   data-motion="lead"     the one piece of motion the screen is about (a 3D scene, a film, a hero sequence)
//   data-motion="ambient"  a quiet background loop (grain, a slow drift, a marquee)
import { atRest, budgets, controls, expect, motionLog, open, routes, scenes, scrollTo, stops, test, type Animation } from './kit';

const b = budgets.motion;
const LAYOUT = ['width', 'height', 'top', 'left', 'right', 'bottom', 'margin', 'padding', 'inset', 'font-size', 'line-height', 'letter-spacing', 'border-width', 'gap', 'flex-basis', 'grid-template'];
const MOVES = ['transform', 'translate', 'rotate', 'scale', 'offset-distance', 'offset-path'];
const FADES = ['opacity', 'visibility', 'color', 'background-color', 'border-color', 'outline-color', 'box-shadow', 'fill', 'stroke', 'filter', 'backdrop-filter'];
const has = (a: Animation, props: string[]) => a.props.some((p) => props.some((l) => p === l || p.startsWith(l + '-')));
const label = (a: Animation) => `${a.who} ${a.name}`;
const uniq = (list: string[]) => [...new Set(list)];

for (const route of routes) {
  test(`motion ${route}: one lead, and everything else comes to rest`, async ({ page, pixels }) => {
    test.slow();
    await open(page, route);
    const roles = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-motion]')].filter((el) => !['lead', 'ambient'].includes(el.dataset.motion ?? '')).map((el) => (window as any).__ui.describe(el)));
    expect.soft(roles, 'data-motion is "lead" or "ambient"').toEqual([]);

    const stray = new Set<string>();
    const clashes: string[] = [];
    let movingAt: number | null = null;
    for (const y of await stops(page)) {
      await scrollTo(page, y);
      const rest = await atRest(page, pixels);
      rest.stray.forEach((s) => stray.add(s));
      for (const [role, most] of [['lead', b.maxLeadInView], ['ambient', b.maxAmbientInView]] as const) {
        const moving = rest.moving.filter((r) => r.role === role).map((r) => r.who);
        if (moving.length > most) clashes.push(`${moving.join(' and ')} move at once as ${role} (scrolled to ${y}px)`);
      }
      if (rest.moving.length && movingAt === null) movingAt = y;
    }
    expect.soft([...stray], `still moving ${b.restAfterMs}ms after the page stopped. Let it come to rest, or declare it on the element: data-motion="lead" for the one thing the screen is about, "ambient" for a quiet background loop`).toEqual([]);
    expect.soft(clashes, `competing motion: at most ${b.maxLeadInView} lead and ${b.maxAmbientInView} ambient region may move in one view. Stop the one that is leaving the screen`).toEqual([]);

    if (!b.pauseControl || movingAt === null) return;
    // WCAG 2.2.2: motion that starts by itself and runs longer than five seconds needs a way to stop it
    await scrollTo(page, movingAt);
    await page.waitForTimeout(5000);
    if (!(await atRest(page, pixels)).moving.length) return;
    const toggle = page.locator('[data-motion-toggle]').first();
    if (!(await toggle.count())) {
      expect.soft('no pause control', 'motion that runs on its own for more than five seconds needs a way to stop it: add <button data-motion-toggle aria-pressed="false">Pause motion</button> that stops every lead and ambient region').toBe('a pause control');
      return;
    }
    await toggle.click();
    expect.soft(await toggle.getAttribute('aria-pressed'), 'the pause control reports its state').toBe('true');
    await scrollTo(page, movingAt);
    const paused = await atRest(page, pixels, { still: true });
    await scenes(page, true);
    await page.waitForTimeout(500);
    const drawing = (await scenes(page)).filter((s) => s.draws > 0).map((s) => `${s.who} (still rendering)`);
    expect.soft([...paused.stray, ...drawing], 'still moving after the pause control was pressed').toEqual([]);
  });

  test(`motion ${route}: transitions are short, cheap and eased`, async ({ page, measure }) => {
    await open(page, route);
    // use the page the way a person would, so its transitions run and are recorded
    for (const y of await stops(page)) { await scrollTo(page, y); await page.waitForTimeout(300); }
    await scrollTo(page, 0);
    for (const c of (await controls(page)).slice(0, 40)) {
      await page.locator(`[data-ui-n="${c.n}"]`).hover({ timeout: 1000 }).catch(() => {});
    }
    await page.mouse.move(1, 1);
    await page.waitForTimeout(200);
    const log = await motionLog(page);
    const timed = log.filter((a) => !a.scroll && a.iterations !== Infinity);
    const length = (a: Animation) => a.duration * a.iterations;

    expect.soft(uniq(log.filter((a) => has(a, LAYOUT)).map((a) => `${label(a)} animates ${a.props.filter((p) => LAYOUT.some((l) => p === l || p.startsWith(l + '-'))).join(', ')}`)),
      'layout properties stutter: animate transform and opacity instead').toEqual([]);
    expect.soft(uniq(timed.filter((a) => a.control && a.duration > b.controlMs).map((a) => `${label(a)} takes ${a.duration}ms`)),
      `a control answers within ${b.controlMs}ms: use var(--duration-fast) or var(--duration-base)`).toEqual([]);
    expect.soft(uniq(timed.filter((a) => !a.control && !a.role && length(a) > b.entranceMs).map((a) => `${label(a)} takes ${length(a)}ms`)),
      `content arrives within ${b.entranceMs}ms. A longer sequence belongs to the declared lead`).toEqual([]);
    expect.soft(uniq(timed.filter((a) => !a.role && length(a) <= b.entranceMs && a.delay + length(a) > b.restAfterMs).map((a) => `${label(a)} ends ${a.delay + length(a)}ms after it is triggered`)),
      `the page is at rest within ${b.restAfterMs}ms: shorten the delays (stagger with var(--stagger))`).toEqual([]);
    expect.soft(uniq(log.filter((a) => a.iterations === Infinity && !a.role && !a.busy).map(label)),
      'loops forever outside a declared region: stop it, or declare it with data-motion (a loading indicator is exempt inside [aria-busy="true"])').toEqual([]);
    expect.soft(uniq(timed.filter((a) => has(a, MOVES) && a.duration > 150 && !a.easings.length).map(label)),
      'moves at constant speed, which reads as mechanical: use var(--ease-out)').toEqual([]);
    const curves = uniq(timed.flatMap((a) => a.easings));
    measure('easing curves', curves.length, b.maxEasings, `Found ${curves.join(' | ')}. One motion language: take every curve from the tokens.`);

    // the motion inventory for the PR: one row per element and role
    const rows = new Map<string, { who: string; props: Set<string>; ms: number; loops: boolean; role: string }>();
    for (const a of log) {
      const role = a.role ?? (a.control ? 'control' : 'content');
      const row = rows.get(`${a.who}|${role}`) ?? { who: a.who, props: new Set<string>(), ms: 0, loops: false, role };
      a.props.forEach((p) => row.props.add(p.replace(/^border-(top|right|bottom|left)-/, 'border-')));
      row.ms = Math.max(row.ms, Math.round(a.duration));
      row.loops ||= a.iterations === Infinity;
      rows.set(`${a.who}|${role}`, row);
    }
    await test.info().attach('ui-motion', { body: JSON.stringify([...rows.values()].map((r) => ({ ...r, props: [...r.props].join(', ') }))), contentType: 'application/json' });
  });

  test(`motion ${route}: scrolling stays native`, async ({ page }) => {
    test.skip(!b.nativeScroll, 'budgets.motion.nativeScroll is off: this project drives its own scrolling');
    await open(page, route);
    const turn = Math.round(page.viewportSize()!.height / 2);
    const points = await page.evaluate((turn) => {
      if (document.documentElement.scrollHeight - innerHeight < turn) return [];
      // something that scrolls on its own (a list, a code block, an embedded page) is entitled to the wheel
      const inner = (x: number, y: number) => {
        for (let el = document.elementFromPoint(x, y); el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
          if (el.tagName === 'IFRAME' || (/auto|scroll/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 1)) return true;
        }
        return false;
      };
      const out: { x: number; y: number; over: string }[] = [];
      const spot = [[0.5, 0.5], [0.25, 0.5], [0.75, 0.5], [0.5, 0.25], [0.5, 0.75]].map(([fx, fy]) => ({ x: innerWidth * fx, y: innerHeight * fy })).find((p) => !inner(p.x, p.y));
      if (spot) out.push({ ...spot, over: 'the page' });
      // a scene is where a page most often swallows the wheel (a camera that zooms): turn it there too
      for (const el of document.querySelectorAll('[data-motion], canvas')) {
        const r = el.getBoundingClientRect();
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        if (r.width > 0 && x > 0 && y > 0 && x < innerWidth && y < innerHeight && !inner(x, y)) { out.push({ x, y, over: (window as any).__ui.describe(el) }); break; }
      }
      return out;
    }, turn);
    test.skip(!points.length, 'nothing to scroll, or every part of the first screen scrolls on its own');

    const elsewhere: string[] = [], late: string[] = [];
    for (const p of points) {
      await scrollTo(page, 0);
      await page.mouse.move(p.x, p.y);
      await page.mouse.wheel(0, turn);
      await page.waitForTimeout(200);
      const soon = await page.evaluate(() => scrollY);
      let y = soon;
      for (let still = 0, i = 0; still < 3 && i < 40; i++) {
        await page.waitForTimeout(50);
        const now = await page.evaluate(() => scrollY);
        still = Math.abs(now - y) < 1 ? still + 1 : 0;
        y = now;
      }
      if (Math.abs(y - turn) > 4) elsewhere.push(`over ${p.over}, a ${turn}px turn of the wheel moved the page ${Math.round(y)}px`);
      else if (soon < turn * 0.9) late.push(`over ${p.over}, the page had moved ${Math.round(soon)}px of ${turn}px after 200ms`);
    }
    expect.soft(elsewhere, 'scrolling belongs to the person: no script and no snapping may change how far the wheel moves the page, and nothing under the pointer may swallow it').toEqual([]);
    expect.soft(late, 'the page answers the wheel late: smoothing the scroll in script makes it feel slow. Let the browser scroll').toEqual([]);
  });

  test(`motion ${route}: reduced motion means still`, async ({ page, pixels }) => {
    test.slow();
    await open(page, route, { motion: 'reduce' });
    const moving = new Set<string>();
    const drawing = new Set<string>();
    for (const y of await stops(page)) {
      await scrollTo(page, y);
      await scenes(page, true);
      (await atRest(page, pixels, { still: true })).stray.forEach((s) => moving.add(s));
      // one still frame is fine; a stream of them is a render loop
      (await scenes(page)).filter((s) => s.drawFrames > 2).forEach((s) => drawing.add(s.who));
    }
    expect.soft([...moving], 'still moving under prefers-reduced-motion: show a still frame or the poster instead').toEqual([]);
    expect.soft([...drawing], 'a scene keeps rendering under prefers-reduced-motion: show its poster, or draw one still frame').toEqual([]);
    // a short fade may stay, and a loading indicator may go on fading; movement and other loops may not
    const ignoring = (await motionLog(page)).filter((a) => a.duration > 50 && (!a.props.every((p) => FADES.includes(p)) || (a.iterations === Infinity && !a.busy)));
    expect.soft(uniq(ignoring.map(label)), 'these ignore prefers-reduced-motion: use the motion tokens (they drop to 0ms), or keep only a short fade').toEqual([]);
  });
}
