// Runs in the page before its own scripts (kit.ts injects it). It records what the page does and
// changes nothing it draws: paint timings, every animation that ran, and every WebGL draw and upload.
// Factory-owned: the specs read window.__ui.
(() => {
  if (window.__ui) return;
  const ui = (window.__ui = { lcp: 0, cls: 0, shifts: [], longest: 0, input: { ms: 0, type: '', who: '' }, animations: [], gl: { attempts: 0, contexts: [] } });

  const describe = (el) => {
    if (!el || !el.tagName) return '?';
    const cls = typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
    return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + cls;
  };
  ui.describe = describe;

  // ---- the page's colour on its first frame: a page that ends dark but first paints white flashes
  const canvas = () => {
    for (const el of [document.body, document.documentElement]) {
      const c = el && getComputedStyle(el).backgroundColor;
      if (c && c !== 'transparent' && !/,\s*0\)$/.test(c)) return c;
    }
    return 'rgb(255, 255, 255)';
  };
  ui.canvas = canvas;
  requestAnimationFrame(() => { ui.firstPaint = canvas(); });
  // a loading indicator: it may loop for as long as the wait lasts, and the motion checks leave it alone
  ui.busy = '[aria-busy="true"], [role="progressbar"], [data-loading]';

  // ---- paint, layout shift, long tasks, answers to input
  const observe = (type, each, options) => {
    try { new PerformanceObserver((list) => list.getEntries().forEach(each)).observe({ type, buffered: true, ...options }); } catch { /* not supported */ }
  };
  observe('largest-contentful-paint', (e) => { ui.lcp = e.startTime; });
  observe('longtask', (e) => { ui.longest = Math.max(ui.longest, e.duration); });
  observe('layout-shift', (e) => {
    if (e.hadRecentInput) return;
    ui.cls += e.value;
    ui.shifts.push({ value: e.value, who: (e.sources || []).map((s) => describe(s.node)).filter((w) => w !== '?').slice(0, 3) });
  });

  // from the input reaching the page to the page's own handlers finishing: the wait a busy main thread or a
  // heavy handler adds. Painting is left out, because a machine without a GPU paints slowly whatever the page does.
  observe('event', (e) => {
    const ms = e.processingEnd - e.startTime;
    if (ms > ui.input.ms) ui.input = { ms, type: e.name, who: describe(e.target) };
  }, { durationThreshold: 16 });

  // ---- animations: CSS animations, CSS transitions and element.animate(), logged once each
  const seen = new WeakSet();
  const kebab = (k) => k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
  const log = (a, kind) => {
    try {
      const effect = a.effect;
      if (seen.has(a) || !effect || !effect.target) return;
      seen.add(a);
      const el = effect.target;
      const t = effect.getComputedTiming();
      const frames = effect.getKeyframes();
      const region = el.closest('[data-motion]');
      ui.animations.push({
        kind,
        who: describe(el) + (effect.pseudoElement || ''),
        name: a.animationName || a.transitionProperty || a.id || 'animate()',
        props: [...new Set(frames.flatMap((k) => Object.keys(k)))].filter((k) => !['offset', 'computedOffset', 'easing', 'composite'].includes(k)).map(kebab),
        duration: Number(t.duration) || 0,
        delay: Number(t.delay) || 0,
        iterations: t.iterations,
        easings: [...new Set([t.easing, ...frames.map((k) => k.easing)])].filter((e) => e && e !== 'linear'),
        scroll: !!a.timeline && !(a.timeline instanceof DocumentTimeline),
        role: region ? region.dataset.motion : null,
        busy: !!el.closest(ui.busy),
        control: !!el.closest('a[href], button, [role="button"], input, select, textarea, summary, label'),
        el,
      });
    } catch { /* a detached or exotic effect: nothing to record */ }
  };
  const fromEvent = (kind, match) => (e) => {
    if (!(e.target instanceof Element)) return;
    for (const a of e.target.getAnimations({ subtree: true })) if (a.effect && a.effect.target === e.target && match(a, e)) log(a, kind);
  };
  document.addEventListener('animationstart', fromEvent('animation', (a, e) => a.animationName === e.animationName), true);
  document.addEventListener('transitionrun', fromEvent('transition', (a, e) => a.transitionProperty === e.propertyName), true);
  const animate = Element.prototype.animate;
  Element.prototype.animate = function (...args) {
    const a = animate.apply(this, args);
    log(a, 'script');
    return a;
  };
  /** Everything that has animated so far, minus anything inside an ignored selector. */
  ui.motion = (ignore) => {
    for (const a of document.getAnimations()) log(a, a.animationName ? 'animation' : a.transitionProperty ? 'transition' : 'script');
    const skip = (el) => !!ignore && !!el.closest(ignore);
    return ui.animations.filter((a) => !skip(a.el)).map(({ el, ...rest }) => rest);
  };

  // ---- WebGL: contexts, draw calls and triangles per frame, estimated GPU memory
  const gl = ui.gl;
  const state = new WeakMap(); // context -> its record in gl.contexts
  const fresh = (canvas, type) => ({
    canvas, type, lost: false, live: false, frame: { draws: 0, tris: 0 },
    draws: 0, maxDraws: 0, maxTris: 0, drawFrames: 0,
    textures: new Map(), buffers: new Map(), renderbuffers: new Map(),
  });
  let ticking = false;
  const tick = () => {
    for (const c of gl.contexts) {
      if (c.frame.draws) {
        c.live = true;
        c.drawFrames++;
        c.draws += c.frame.draws;
        c.maxDraws = Math.max(c.maxDraws, c.frame.draws);
        c.maxTris = Math.max(c.maxTris, c.frame.tris);
      }
      c.frame.draws = 0;
      c.frame.tris = 0;
    }
    requestAnimationFrame(tick);
  };
  const patchContext = (Canvas) => {
    if (!Canvas) return;
    const getContext = Canvas.prototype.getContext;
    Canvas.prototype.getContext = function (type, ...rest) {
      const wanted3d = /webgl|webgpu/.test(String(type));
      if (wanted3d) gl.attempts++;
      if (wanted3d && window.__uiNoWebGL) return null; // scene.spec.ts: prove the fallback
      const ctx = getContext.call(this, type, ...rest);
      if (ctx && /webgl/.test(String(type)) && !state.has(ctx)) {
        const record = fresh(this, type);
        state.set(ctx, record);
        gl.contexts.push(record);
        if (this.addEventListener) this.addEventListener('webglcontextlost', () => { record.lost = true; });
        if (!ticking) { ticking = true; requestAnimationFrame(tick); }
      }
      return ctx;
    };
  };
  patchContext(window.HTMLCanvasElement);
  patchContext(window.OffscreenCanvas);

  const TRIANGLES = { 4: (n) => n / 3, 5: (n) => n - 2, 6: (n) => n - 2 }; // TRIANGLES, TRIANGLE_STRIP, TRIANGLE_FAN
  const drew = (ctx, mode, count, instances) => {
    const c = state.get(ctx);
    if (!c) return;
    c.frame.draws++;
    const each = TRIANGLES[mode] ? Math.max(0, Math.floor(TRIANGLES[mode](count))) : 0;
    c.frame.tris += each * (instances === undefined ? 1 : instances);
  };
  const sum = (list, offset, n) => { let total = 0; for (let i = 0; i < n; i++) total += list[offset + i] || 0; return total; };

  // bytes per pixel on the GPU, roughly: enough to tell 20 MB from 200 MB
  const FLOAT = 0x1406, HALF_FLOAT = 0x140b, HALF_FLOAT_OES = 0x8d61;
  const BPP = {
    0x1906: 1, 0x1909: 1, 0x190a: 2, 0x8229: 1, 0x822b: 2, 0x822d: 2, 0x822e: 4, 0x822f: 4, 0x8230: 8,
    0x881a: 8, 0x881b: 6, 0x8814: 16, 0x8815: 12, 0x81a5: 2, 0x81a6: 4, 0x8cac: 4, 0x88f0: 4,
  };
  const compressed = (f) => (f >= 0x83f0 && f <= 0x83f3) || (f >= 0x8c00 && f <= 0x8c03) || (f >= 0x9270 && f <= 0x9279)
    || (f >= 0x93b0 && f <= 0x93bd) || (f >= 0x8e8c && f <= 0x8e8f) || (f >= 0x8dbb && f <= 0x8dbe) || f === 0x8d64;
  const bpp = (internal, type) => BPP[internal] || (compressed(internal) ? 1 : type === FLOAT ? 16 : type === HALF_FLOAT || type === HALF_FLOAT_OES ? 8 : 4);
  const BINDING = { 0x0de1: 0x8069, 0x8513: 0x8514, 0x806f: 0x806a, 0x8c1a: 0x8c1d };
  const bound = (ctx, target) => ctx.getParameter(BINDING[target >= 0x8515 && target <= 0x851a ? 0x8513 : target] || 0x8069);
  const store = (ctx, target, key, bytes, mips) => {
    const c = state.get(ctx);
    const tex = c && bound(ctx, target);
    if (!tex) return;
    if (!c.textures.has(tex)) c.textures.set(tex, { parts: new Map(), mips: false });
    c.textures.get(tex).parts.set(key, bytes);
    if (mips) c.textures.get(tex).mips = true; // a full mip chain adds a third, once
  };
  const sizeOf = (src) => [src.videoWidth || src.naturalWidth || src.displayWidth || src.width || 0, src.videoHeight || src.naturalHeight || src.displayHeight || src.height || 0];

  const wrap = (proto, name, before) => {
    const original = proto[name];
    if (typeof original !== 'function') return;
    proto[name] = function (...args) {
      try { before(this, args); } catch { /* never break the page's own call */ }
      return original.apply(this, args);
    };
  };
  for (const Context of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (!Context) continue;
    const p = Context.prototype;
    wrap(p, 'drawArrays', (ctx, [mode, , count]) => drew(ctx, mode, count));
    wrap(p, 'drawElements', (ctx, [mode, count]) => drew(ctx, mode, count));
    wrap(p, 'drawRangeElements', (ctx, [mode, , , count]) => drew(ctx, mode, count));
    wrap(p, 'drawArraysInstanced', (ctx, [mode, , count, instances]) => drew(ctx, mode, count, instances));
    wrap(p, 'drawElementsInstanced', (ctx, [mode, count, , , instances]) => drew(ctx, mode, count, instances));
    wrap(p, 'texImage2D', (ctx, a) => {
      if (a[1] !== 0) return; // level 0 only; mipmaps are added by generateMipmap below
      const [w, h] = a.length >= 9 ? [a[3], a[4]] : sizeOf(a[5] || {});
      store(ctx, a[0], a[0], w * h * bpp(a[2], a.length >= 9 ? a[7] : a[4]));
    });
    wrap(p, 'texStorage2D', (ctx, [target, levels, internal, w, h]) => store(ctx, target, target, w * h * bpp(internal) * (target === 0x8513 ? 6 : 1), levels > 1));
    wrap(p, 'texImage3D', (ctx, a) => { if (a[1] === 0) store(ctx, a[0], a[0], a[3] * a[4] * a[5] * bpp(a[2], a[8])); });
    wrap(p, 'texStorage3D', (ctx, [target, levels, internal, w, h, d]) => store(ctx, target, target, w * h * d * bpp(internal), levels > 1));
    wrap(p, 'compressedTexImage2D', (ctx, a) => {
      const data = a[6];
      store(ctx, a[0], a[0] * 100 + a[1], typeof data === 'number' ? data : (data && data.byteLength) || a[3] * a[4]);
    });
    wrap(p, 'generateMipmap', (ctx, [target]) => {
      const c = state.get(ctx);
      const tex = c && c.textures.get(bound(ctx, target));
      if (tex) tex.mips = true;
    });
    wrap(p, 'deleteTexture', (ctx, [tex]) => { const c = state.get(ctx); if (c) c.textures.delete(tex); });
    const renderbuffer = (ctx, samples, internal, w, h) => {
      const c = state.get(ctx);
      const rb = c && ctx.getParameter(0x8ca7);
      if (rb) c.renderbuffers.set(rb, w * h * bpp(internal) * Math.max(1, samples));
    };
    wrap(p, 'renderbufferStorage', (ctx, [, internal, w, h]) => renderbuffer(ctx, 1, internal, w, h));
    wrap(p, 'renderbufferStorageMultisample', (ctx, [, samples, internal, w, h]) => renderbuffer(ctx, samples, internal, w, h));
    wrap(p, 'deleteRenderbuffer', (ctx, [rb]) => { const c = state.get(ctx); if (c) c.renderbuffers.delete(rb); });
    wrap(p, 'bufferData', (ctx, [target, data, , , length]) => {
      const c = state.get(ctx);
      const buffer = c && (target === 0x8892 ? ctx.getParameter(0x8894) : target === 0x8893 ? ctx.getParameter(0x8895) : null);
      if (!buffer) return;
      const bytes = typeof data === 'number' ? data : !data ? 0 : length ? length * (data.BYTES_PER_ELEMENT || 1) : data.byteLength;
      c.buffers.set(buffer, bytes);
    });
    wrap(p, 'deleteBuffer', (ctx, [buffer]) => { const c = state.get(ctx); if (c) c.buffers.delete(buffer); });
    // instancing and batching in WebGL 1 arrive as extensions
    const getExtension = p.getExtension;
    p.getExtension = function (name) {
      const ext = getExtension.call(this, name);
      const ctx = this;
      if (ext && !ext.__ui) {
        ext.__ui = true;
        const hook = (method, before) => {
          const original = ext[method];
          if (typeof original === 'function') ext[method] = function (...args) { try { before(args); } catch { /* keep going */ } return original.apply(ext, args); };
        };
        hook('drawArraysInstancedANGLE', ([mode, , count, instances]) => drew(ctx, mode, count, instances));
        hook('drawElementsInstancedANGLE', ([mode, count, , , instances]) => drew(ctx, mode, count, instances));
        hook('multiDrawArraysWEBGL', ([mode, , , counts, offset, n]) => drew(ctx, mode, sum(counts, offset, n)));
        hook('multiDrawElementsWEBGL', ([mode, counts, offset, , , , n]) => drew(ctx, mode, sum(counts, offset, n)));
      }
      return ext;
    };
  }

  const total = (map) => { let bytes = 0; for (const v of map.values()) bytes += v; return bytes; };
  /** One row per WebGL context that has drawn. `reset` starts a new counting window. */
  ui.scenes = (reset) => {
    const rows = gl.contexts.filter((c) => c.live || c.frame.draws > 0).map((c) => {
      const box = c.canvas.getBoundingClientRect ? c.canvas.getBoundingClientRect() : { width: 0, height: 0, top: 0, bottom: 0 };
      let textures = 0;
      for (const t of c.textures.values()) textures += total(t.parts) * (t.mips ? 4 / 3 : 1);
      const host = c.canvas.closest ? c.canvas.closest('[data-motion]') : null;
      return {
        who: (host && host !== c.canvas ? describe(host) + ' ' : '') + describe(c.canvas), type: c.type, lost: c.lost,
        host: [...document.querySelectorAll('[data-motion]')].indexOf(host),
        x: box.left || 0, y: box.top || 0, cssWidth: box.width, cssHeight: box.height, width: c.canvas.width, height: c.canvas.height,
        inView: box.bottom > 0 && box.top < innerHeight && box.width > 0,
        draws: c.draws, drawFrames: c.drawFrames, maxDraws: c.maxDraws, maxTris: c.maxTris,
        textureMb: (textures + total(c.renderbuffers)) / 1048576, geometryMb: total(c.buffers) / 1048576,
      };
    });
    if (reset) for (const c of gl.contexts) { c.draws = 0; c.drawFrames = 0; c.maxDraws = 0; c.maxTris = 0; }
    return rows;
  };
})();
