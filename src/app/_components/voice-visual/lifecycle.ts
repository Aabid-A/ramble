// The lead's lifecycle, from the ui-design skill's scene-lifecycle.js, kept rule for rule:
// nothing loads until the host is near the viewport; reduced motion, no WebGL or a failed
// load leave the still in place; frames are drawn only while the host is on screen, the tab
// is visible and something is still moving; the buffer is capped at 2x.
// Three changes: the scene says after each frame whether it is still moving, so a ring at
// rest draws nothing until invalidate() (a new state, the pointer, a voice); the canvas
// may reach past the host (CSS gives it room), so the scene gets both sizes; and reduced
// motion turned on mid-session hands the place back to the still, whose brightness keeps
// following the voice, instead of leaving a frozen ring over it. There is no pause
// control: the owner chose always-on motion, with reduced motion the only stop.

type Size = { width: number; height: number };

export type Scene = {
  /** Draws one frame `dt` seconds after the last; returns true while anything still moves. */
  render(dt: number): boolean;
  /** `box`: the host, which sizes the drawing; `drawn`: the canvas, centred on it, in CSS pixels. */
  resize(box: Size, drawn: Size, dpr: number): void;
  dispose(): void;
};

export type Mounted = { invalidate(): void; destroy(): void };

/** The drawing buffer for a canvas `drawn` CSS pixels big, and the pixel ratio it is drawn
 *  at: the screen's, capped at `maxDpr`. The size is rounded down, so a fractional box never
 *  takes it past the cap. */
export function bufferSize(
  drawn: Size,
  screenDpr: number,
  maxDpr: number,
): Size & { dpr: number } {
  const dpr = Math.min(screenDpr, maxDpr);
  return {
    width: Math.floor(drawn.width * dpr),
    height: Math.floor(drawn.height * dpr),
    dpr,
  };
}

export function mountScene(
  host: HTMLElement,
  create: (canvas: HTMLCanvasElement) => Promise<Scene>,
  { maxDpr = 2, margin = "200px" } = {},
): Mounted {
  const query = matchMedia("(prefers-reduced-motion: reduce)");
  // Read once here, then only from the change event. Chromium drops the event for a list
  // whose `matches` was read between the change and the event, as each drawn frame would.
  let reduced = query.matches;
  let scene: Scene | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let frame = 0;
  let onScreen = false;
  let moving = true;
  let last = 0;
  let starting = false;
  let dead = false;

  const wanted = () =>
    scene !== null && onScreen && !document.hidden && !reduced && moving;
  function schedule() {
    if (!frame && wanted()) frame = requestAnimationFrame(draw);
  }
  function draw(now: number) {
    frame = 0;
    if (!wanted() || !scene) return;
    const dt = Math.min((now - (last || now)) / 1000, 0.1); // time stands still while nothing is drawn
    last = now;
    moving = scene.render(dt);
    if (!moving) last = 0;
    schedule();
  }
  function invalidate() {
    moving = true;
    schedule();
  }
  function resize() {
    // not laid out (display: none on the way): its size would read as "auto"
    if (!scene || !canvas || !canvas.getClientRects().length) return;
    // the visual is sized by the screen, so its box is rarely whole pixels: read the used
    // size, which a press's scale doesn't change (clientWidth rounds it)
    const css = getComputedStyle(canvas);
    const drawn = {
      width: parseFloat(css.width),
      height: parseFloat(css.height),
    };
    const buffer = bufferSize(drawn, devicePixelRatio, maxDpr);
    canvas.width = buffer.width;
    canvas.height = buffer.height;
    scene.resize(
      { width: host.clientWidth, height: host.clientHeight },
      drawn,
      buffer.dpr,
    );
    invalidate();
  }
  async function start() {
    if (scene || starting || dead || reduced) return; // reduced motion: the still is the scene
    starting = true;
    const next = document.createElement("canvas");
    next.setAttribute("aria-hidden", "true"); // the button around it carries the name
    try {
      scene = await create(next);
    } catch {
      dead = true; // no WebGL, or the shaders failed: the still stays
      return;
    }
    if (dead) {
      scene.dispose(); // unmounted while it was starting
      scene = null;
      return;
    }
    canvas = next;
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      destroy();
    });
    host.append(canvas);
    sizes.observe(host);
    resize();
    reveal();
  }
  /** CSS fades the canvas in over the still while the ring may move, and back out when
   *  reduced motion stops it. */
  function reveal() {
    if (scene) host.toggleAttribute("data-scene-ready", !reduced);
  }
  function destroy() {
    dead = true;
    cancelAnimationFrame(frame);
    frame = 0;
    near.disconnect();
    seen.disconnect();
    sizes.disconnect();
    document.removeEventListener("visibilitychange", schedule);
    query.removeEventListener("change", motionChanged);
    scene?.dispose();
    canvas?.remove();
    host.removeAttribute("data-scene-ready");
    scene = null;
    canvas = null;
  }
  function motionChanged(e: MediaQueryListEvent) {
    reduced = e.matches;
    void start();
    reveal();
    last = 0;
    invalidate();
  }

  const near = new IntersectionObserver(
    ([e]) => {
      if (e.isIntersecting) void start();
    },
    { rootMargin: margin },
  );
  const seen = new IntersectionObserver(([e]) => {
    onScreen = e.isIntersecting;
    last = 0;
    schedule();
  });
  const sizes = new ResizeObserver(() => resize());
  near.observe(host);
  seen.observe(host);
  document.addEventListener("visibilitychange", schedule);
  query.addEventListener("change", motionChanged);

  return { invalidate, destroy };
}
