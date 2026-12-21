// The live voice visual in raw WebGL: one draw call of point sprites on direction A's
// twisted ring ("Orbit", design-references/directions/29/a). The ring is a tube of
// elliptic cross-section, twisted as it goes round; each particle has a home on its
// surface and is pushed out along the surface normal by the voice, healing back as
// the voice fades; the whole ring swells and brightens with the voice's loudness.
// A mouse or pen over the ring stirs the particles near it aside (stir.ts), on top
// of whatever the voice is doing. Loaded with a dynamic import, so
// the page pays nothing until it starts.
import { readLevel } from "./level";
import { atRest, ease, formFor, type Form, type VisualState } from "./forms";
import type { Scene } from "./lifecycle";
import { calm, leave, move, step, stirring } from "./stir";

/** Fewer particles over a wider tube than the first ring (14,000 over a 0.30 x 0.11 tube),
 *  so the cloud reads loose and airy at rest (the owner, 2026-12-20). By arithmetic, not
 *  measurement: 2.1x fewer per unit of surface, about 1.45x the spacing between them. */
const COUNT = 8000;
/** The tube's half-widths, and the shell its particles sit in rather than on a hard
 *  skin, which is what makes the edge soft: `shell` is the shell's depth as a share of
 *  the tube, `inside` the share of it inside the surface. 0.25 and 0.6 put particles
 *  from 15% inside the surface to 10% outside it, so the soft edge doesn't widen the
 *  outline. */
const TUBE = { a: 0.35, b: 0.13, shell: 0.25, inside: 0.6 };
/** The ring's extent in scene units, across and up, at rest: the host fits it, so the
 *  ring lands on the still. A loud voice swells it into the canvas's room past the host. */
const FIT = { width: 3.1, height: 1.88 };

const VERTEX = `
const float TUBE_A = ${TUBE.a.toFixed(3)}, TUBE_B = ${TUBE.b.toFixed(3)}, SHELL = ${TUBE.shell.toFixed(3)}, INSIDE = ${TUBE.inside.toFixed(3)};
attribute vec4 aHome;   // u (round the ring), v (round the tube), j, j2: per-particle randoms
attribute vec2 aSpark;  // j3, j4
uniform float uT, uAmp, uSpeak, uHeat, uThink, uSpin, uTilt, uYaw, uScale, uDpr, uDens;
uniform float uGlow;    // the voice's loudness now: the ring swells and brightens with it
uniform float uSplit, uSegs; // the hologram: how far the ring has broken, into how many arcs
uniform vec2 uHalf;     // half the canvas in CSS pixels (it reaches past the host)
uniform vec3 uStir;     // the pointer's stir: x, y in CSS pixels from the centre (y up), power
const float LIFT = 0.21;
varying float vAlpha, vHot, vSize, vCore, vGlow;

void main() {
  float u = aHome.x, v = aHome.y, j = aHome.z, j2 = aHome.w;
  // the stage hologram: the ring breaks into one arc per segment, each drawn in on its
  // middle so gaps open between them, and the ring draws in to leave room for the words
  float arc = 6.28318 / max(uSegs, 1.0);
  float mid = (floor(u / arc) + 0.5) * arc;
  u = mix(u, mid + (u - mid) * 0.62, uSplit);
  float tw = 1.5 * u + 0.2 * uT;
  float a = TUBE_A * (1.0 + 0.2 * sin(3.0 * u + 0.5 * uT)) * (1.0 - 0.45 * uThink);
  float b = TUBE_B * (1.0 - 0.3 * uThink);
  // each particle sits a little inside or outside the surface, so the edge is soft
  float shell = 1.0 + SHELL * (fract(j * 7.31 + j2 * 3.17) - INSIDE);
  float lx = a * shell * cos(v), lz = b * shell * sin(v);
  float ct = cos(tw), st = sin(tw);
  float x1 = lx * ct - lz * st, z1 = lx * st + lz * ct;
  // the voice: noise along the surface normal, a few sparks thrown further
  float n = sin(4.0 * u + 3.1 * uT + j * 6.0) * sin(3.0 * v - 2.3 * uT) + (j2 - 0.5) * 0.7;
  float spark = aSpark.x > 0.965 ? 1.4 * aSpark.y : 0.0;
  float push = uAmp * (0.75 * n + spark);
  // Ramble speaking: ordered waves round the ring
  float wave = sin(6.0 * u - 5.0 * uT) * (0.6 + 0.4 * sin(2.0 * u + uT));
  float w = uSpeak * wave;
  x1 *= 1.0 + push + 0.55 * w;
  z1 *= 1.0 + push + 0.55 * w;
  float R = (1.0 + x1 + uAmp * 0.05 * sin(9.0 * u + 4.0 * uT) + 0.07 * w) * (1.0 - 0.14 * uThink) * (1.0 - 0.32 * uSplit) * (1.0 + 0.1 * uGlow);
  vec3 p = vec3(R * cos(u), R * sin(u), z1);

  // the camera: spin round the ring's axis, tilt, then the yaw the pointer steers
  float cs = cos(uSpin), sn = sin(uSpin);
  float X = p.x * cs - p.y * sn, Y = p.x * sn + p.y * cs;
  float cT = cos(uTilt), sT = sin(uTilt);
  float Y2 = Y * cT - p.z * sT, Z2 = Y * sT + p.z * cT;
  float cY = cos(uYaw), sY = sin(uYaw);
  float X3 = X * cY + Z2 * sY, Z3 = -X * sY + Z2 * cY;
  float f = 4.0 / (4.0 + Z3);
  // the tilted ring sits high in its own frame; LIFT centres it in the canvas
  vec2 s = vec2(X3 * f, -(Y2 * f + LIFT)) * uScale;
  // the pointer's stir, on top of every state's own motion: particles near it are pushed
  // aside and turned a little round it, each by its own amount so they scatter rather
  // than pile up, and settle back as its power heals. It gives way to the hologram.
  vec2 dp = s - uStir.xy;
  float sig = 0.24 * uScale;
  float stir = uStir.z * (1.0 - uSplit) * exp(-dot(dp, dp) / (2.0 * sig * sig));
  float turn = (0.5 + aSpark.x) * 0.7 * stir;
  float ca = cos(turn), sa = sin(turn);
  s = uStir.xy + mat2(ca, sa, -sa, ca) * dp * (1.0 + (0.35 + aSpark.y) * 0.75 * stir);
  gl_Position = vec4(s / uHalf, 0.0, 1.0);

  // thinking: a bright head orbits the drawn-in ring
  float d = mod(u - uT * 1.4 + 3.14159, 6.28318) - 3.14159;
  float head = 1.0 + uThink * (2.2 * exp(-d * d * 3.0) - 0.35);
  float depth = clamp(0.55 - Z3 * 0.6, 0.0, 1.0);
  float band = 1.0 + 0.9 * uSpeak * max(0.0, wave);
  // broken into arcs, the ring dims so the hologram's words read over it
  vAlpha = (1.0 - 0.75 * uSplit) * uDens * band * head * (0.18 + 0.5 * depth) * (0.75 + 0.3 * uAmp + 0.75 * uGlow) * (1.0 + 0.2 * stir);
  float edge = uHeat * 0.85 + 0.08;
  vHot = 1.0 - smoothstep(edge - 0.02, edge + 0.02, j);
  vCore = (0.6 + 0.25 * f) * uDpr;   // the sharp dot's radius, in device pixels
  vSize = 9.0 * uDpr;                // the sprite, wide enough for the glow
  vGlow = 2.2 * uDpr;                // the glow's spread
  gl_PointSize = vSize;
}`;

const FRAGMENT = `
precision mediump float;
uniform vec3 uInk, uAccent;
varying float vAlpha, vHot, vSize, vCore, vGlow;

void main() {
  float d = length(gl_PointCoord - 0.5) * vSize;          // device pixels from the centre
  float core = clamp(vCore + 0.5 - d, 0.0, 1.0);
  float glow = 0.16 * exp(-d * d / (2.0 * vGlow * vGlow));
  float a = vAlpha * (core + glow);
  if (a < 0.002) discard;
  gl_FragColor = vec4(mix(uInk, uAccent, vHot), a);
}`;

/** Seeded so the ring, and the still made from it, look the same on every load. */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function particles() {
  const r = rng(3);
  const home = new Float32Array(COUNT * 4);
  const spark = new Float32Array(COUNT * 2);
  for (let i = 0; i < COUNT; i++) {
    home.set([r() * Math.PI * 2, r() * Math.PI * 2, r(), r()], i * 4);
    spark.set([r(), r()], i * 2);
  }
  return { home, spark };
}

/** A token colour as 0..1 RGB; the scene follows tokens.css. */
function token(name: string, fallback: [number, number, number]) {
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  const hex = /^#([0-9a-f]{6})$/i.exec(value)?.[1];
  if (!hex) return fallback.map((c) => c / 255);
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
}

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("no shader");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
    throw new Error(gl.getShaderInfoLog(shader) ?? "shader failed");
  return shader;
}

/** Camera at rest (direction A's view) and how far the pointer may turn it, in radians. */
const VIEW = { spin: 0.6, tilt: 1.08, yaw: -0.18 };
const GAZE = { yaw: 0.26, tilt: 0.14 };

export type VoiceScene = Scene & {
  setState(state: VisualState): void;
  /** Breaks the ring into one arc per segment for the stage hologram; 0 makes it whole. */
  setSplit(segments: number): void;
  /** Pointer position over the window, -1..1 on each axis. */
  look(x: number, y: number): void;
  /** A mouse or pen moved over the visual, at (x, y) CSS pixels from the canvas's top left. */
  stir(x: number, y: number): void;
  /** The pointer left the visual: the stir heals back into the shape. */
  calm(): void;
};

export async function build(canvas: HTMLCanvasElement): Promise<VoiceScene> {
  const gl = canvas.getContext("webgl", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: "low-power",
  });
  if (!gl) throw new Error("no WebGL");

  const program = gl.createProgram();
  const vs = compile(gl, gl.VERTEX_SHADER, VERTEX);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw new Error(gl.getProgramInfoLog(program) ?? "link failed");
  gl.useProgram(program);

  const { home, spark } = particles();
  const buffers = [home, spark].map((data, i) => {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, i === 0 ? "aHome" : "aSpark");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, i === 0 ? 4 : 2, gl.FLOAT, false, 0, 0);
    return buffer;
  });

  const u = (name: string) => gl.getUniformLocation(program, name);
  const uni = {
    t: u("uT"),
    amp: u("uAmp"),
    speak: u("uSpeak"),
    glow: u("uGlow"),
    heat: u("uHeat"),
    think: u("uThink"),
    spin: u("uSpin"),
    tilt: u("uTilt"),
    yaw: u("uYaw"),
    scale: u("uScale"),
    dpr: u("uDpr"),
    dens: u("uDens"),
    split: u("uSplit"),
    segs: u("uSegs"),
    half: u("uHalf"),
    stir: u("uStir"),
    ink: u("uInk"),
    accent: u("uAccent"),
  };
  gl.uniform3fv(uni.ink, token("--ink", [244, 241, 234]));
  gl.uniform3fv(uni.accent, token("--accent", [232, 134, 84]));
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ONE, gl.ONE); // additive glow
  gl.clearColor(0, 0, 0, 0);

  let state: VisualState = "idle";
  let form: Form = formFor("idle");
  let t = 2.2; // the moment the still was made from
  let spin = VIEW.spin;
  const gaze = { x: 0, y: 0, toX: 0, toY: 0 };
  const split = { now: 0, to: 0, segs: 1 };
  const half = { x: 0, y: 0 };
  let stir = calm();

  return {
    setState(next) {
      state = next;
    },
    setSplit(segments) {
      split.to = segments > 0 ? 1 : 0;
      if (segments > 0) split.segs = segments; // kept while the arcs close again
    },
    look(x, y) {
      gaze.toX = x;
      gaze.toY = y;
    },
    stir(x, y) {
      stir = move(stir, x - half.x, half.y - y);
    },
    calm() {
      stir = leave(stir);
    },
    resize(box, drawn, dpr) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      // the ring is sized by the host, so it lands on the still; the canvas around it is
      // bigger, which leaves room for the voice's swell
      const scale = Math.min(box.width / FIT.width, box.height / FIT.height);
      gl.uniform1f(uni.scale, scale);
      gl.uniform1f(uni.dpr, dpr);
      gl.uniform1f(uni.dens, Math.max(0.28, Math.min(1, (scale / 160) ** 1.6)));
      gl.uniform2f(uni.half, drawn.width / 2, drawn.height / 2);
      half.x = box.width / 2; // the pointer arrives relative to the host's box
      half.y = box.height / 2;
    },
    render(dt) {
      const target = formFor(state, readLevel());
      form = ease(form, target, dt);
      t += dt * form.pace;
      spin += dt * 0.5 * form.think; // thinking turns the ring
      const k = 1 - Math.exp(-dt * 3); // the gaze camera drifts, never snaps
      gaze.x += (gaze.toX - gaze.x) * k;
      gaze.y += (gaze.toY - gaze.y) * k;
      split.now += (split.to - split.now) * (1 - Math.exp(-dt * 2.5));
      stir = step(stir, dt);

      gl.uniform1f(uni.t, t);
      gl.uniform1f(uni.amp, form.amp);
      gl.uniform1f(uni.speak, form.speak);
      gl.uniform1f(uni.glow, form.glow);
      gl.uniform1f(uni.heat, form.heat);
      gl.uniform1f(uni.think, form.think);
      gl.uniform1f(uni.spin, spin);
      gl.uniform1f(uni.split, split.now);
      gl.uniform1f(uni.segs, split.segs);
      gl.uniform1f(uni.tilt, VIEW.tilt + gaze.y * GAZE.tilt);
      gl.uniform1f(uni.yaw, VIEW.yaw + gaze.x * GAZE.yaw);
      gl.uniform3f(uni.stir, stir.x, stir.y, stir.power);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.POINTS, 0, COUNT);

      const looking =
        Math.abs(gaze.toX - gaze.x) > 1e-3 ||
        Math.abs(gaze.toY - gaze.y) > 1e-3;
      const breaking = Math.abs(split.to - split.now) > 1e-3;
      return looking || breaking || stirring(stir) || !atRest(form, target);
    },
    dispose() {
      buffers.forEach((b) => gl.deleteBuffer(b));
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteProgram(program);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
