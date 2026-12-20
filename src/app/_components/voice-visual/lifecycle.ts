// The lead's lifecycle, from the ui-design skill's scene-lifecycle.js, kept rule for rule:
// nothing loads until the host is near the viewport; reduced motion, no WebGL or a failed
// load leave the still in place; frames are drawn only while the host is on screen, the tab
// is visible, motion is not paused and something is still moving; the buffer is capped at 2x.
// Two changes: the scene says after each frame whether it is still moving, so a ring at
// rest draws nothing until invalidate() (a new state, the pointer, a voice); and the canvas
// may reach past the host (CSS gives it room), so the scene gets both sizes.

export type Size = { width: number; height: number };

export type Scene = {
  /** Draws one frame `dt` seconds after the last; returns true while anything still moves. */
  render(dt: number): boolean;
  /** `box`: the host, which sizes the drawing; `drawn`: the canvas, centred on it, in CSS pixels. */
  resize(box: Size, drawn: Size, dpr: number): void;
  dispose(): void;
};

export type Mounted = { invalidate(): void; destroy(): void };

export function mountScene(
  host: HTMLElement,
  create: (canvas: HTMLCanvasElement) => Promise<Scene>,
  { maxDpr = 2, margin = "200px" } = {},
): Mounted {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const paused = () =>
    document.documentElement.hasAttribute("data-motion-paused");
  let scene: Scene | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let frame = 0;
  let onScreen = false;
  let moving = true;
  let last = 0;
  let starting = false;
  let dead = false;

  const wanted = () =>
    scene !== null &&
    onScreen &&
    !document.hidden &&
    !paused() &&
    !reduced.matches &&
    moving;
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
    if (!scene || !canvas) return;
    const dpr = Math.min(devicePixelRatio, maxDpr);
    const drawn = { width: canvas.clientWidth, height: canvas.clientHeight };
    canvas.width = Math.round(drawn.width * dpr);
    canvas.height = Math.round(drawn.height * dpr);
    scene.resize(
      { width: host.clientWidth, height: host.clientHeight },
      drawn,
      dpr,
    );
    invalidate();
  }
  async function start() {
    if (scene || starting || dead || reduced.matches) return; // reduced motion: the still is the scene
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
    host.setAttribute("data-scene-ready", ""); // CSS fades the canvas in over the still
  }
  function destroy() {
    dead = true;
    cancelAnimationFrame(frame);
    frame = 0;
    near.disconnect();
    seen.disconnect();
    sizes.disconnect();
    attrs.disconnect();
    document.removeEventListener("visibilitychange", schedule);
    reduced.removeEventListener("change", motionChanged);
    scene?.dispose();
    canvas?.remove();
    host.removeAttribute("data-scene-ready");
    scene = null;
    canvas = null;
  }
  function motionChanged() {
    void start();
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
  const attrs = new MutationObserver(() => {
    last = 0;
    schedule();
  });
  near.observe(host);
  seen.observe(host);
  attrs.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-motion-paused"],
  });
  document.addEventListener("visibilitychange", schedule);
  reduced.addEventListener("change", motionChanged);

  return { invalidate, destroy };
}
