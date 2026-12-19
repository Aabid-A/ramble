// States: every control answers the pointer and the keyboard, at once, and answering never moves the layout.
import { budgets, controls, expect, frames, open, routes, snap, test, type Box } from './kit';

const MOST = 40; // controls checked per route, in page order
const NEEDS = { hover: ['button', 'link'], press: ['button'], focus: ['button', 'link', 'field'] };

for (const route of routes) {
  test(`states ${route}: every control answers hover, press and focus`, async ({ page, pixels, measure }) => {
    test.slow();
    await open(page, route);
    const all = await controls(page);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
    const view = page.viewportSize()!;
    // jump every running transition to its end, so a screenshot shows the state and not the way there
    const settle = async () => {
      await frames(page);
      await page.evaluate(() => document.getAnimations().forEach((a) => { if (a.effect?.getComputedTiming().iterations !== Infinity) try { a.finish(); } catch { /* already over */ } }));
      await frames(page);
    };
    const shifts = () => page.evaluate(() => (window as any).__ui.shifts.length);
    await page.keyboard.press('Tab'); // from here the browser treats focus as keyboard focus
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

    const dead: string[] = [];
    const jumpy: string[] = [];
    for (const c of all.slice(0, MOST)) {
      const el = page.locator(`[data-ui-n="${c.n}"]`);
      await el.evaluate((node) => node.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }));
      const box = await el.boundingBox();
      if (!box) continue;
      const clip: Box = { x: Math.max(0, box.x - 8), y: Math.max(0, box.y - 8), width: 0, height: 0 };
      clip.width = Math.min(view.width, box.x + box.width + 8) - clip.x;
      clip.height = Math.min(view.height, box.y + box.height + 8) - clip.y;
      if (clip.width < 1 || clip.height < 1) continue;
      const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      const away = { x: centre.x < view.width / 2 ? view.width - 2 : 1, y: centre.y < view.height / 2 ? view.height - 2 : 1 };

      await page.mouse.move(away.x, away.y);
      await settle();
      const before = await shifts();
      const rest = await snap(page, clip);
      const missing: string[] = [];

      if (NEEDS.hover.includes(c.kind) || NEEDS.press.includes(c.kind)) {
        await page.mouse.move(centre.x, centre.y);
        await settle();
        const hover = await snap(page, clip);
        if (NEEDS.hover.includes(c.kind) && !(await pixels.changed(rest, hover))) missing.push('hover');
        if (NEEDS.press.includes(c.kind)) {
          // :active without a click, so nothing is submitted or opened
          const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: `[data-ui-n="${c.n}"]` });
          await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['hover', 'active'] });
          await settle();
          if (!(await pixels.changed(hover, await snap(page, clip)))) missing.push('press');
          await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] });
        }
        await page.mouse.move(away.x, away.y);
        await settle();
      }
      await el.evaluate((node: HTMLElement) => node.focus({ preventScroll: true }));
      await settle();
      if (!(await pixels.changed(rest, await snap(page, clip)))) missing.push('focus');
      await el.evaluate((node: HTMLElement) => node.blur());

      if (missing.length) dead.push(`${c.who}: no ${missing.join(', ')} state`);
      if ((await shifts()) > before) jumpy.push(c.who);
    }
    expect.soft(dead, 'every control shows it is hovered (:hover), pressed (:active) and focused (:focus-visible, with the --focus-ring token)').toEqual([]);
    expect.soft(jumpy, 'the layout moved when these were hovered, pressed or focused: change colour, shadow or transform, never size').toEqual([]);
    const slowest = await page.evaluate(() => (window as any).__ui.input as { ms: number; type: string; who: string });
    measure('slowest answer to input', slowest.ms, budgets.speed.inputMs, `${slowest.type} on ${slowest.who}. Answer with a style change at once; do the heavy work after the next frame, or in a worker.`, 'ms');
    test.info().annotations.push({ type: 'checked', description: `${Math.min(all.length, MOST)} of ${all.length} controls` });
  });
}
