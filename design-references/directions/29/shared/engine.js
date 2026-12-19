// Disposable mockup engine: particles on a twisted ring (a signed-distance shape, after axon),
// stirred by voice, morphing into a stage hologram. Canvas 2D, deterministic, for stills and frames.
// A classic script: each option's page calls these globals and defines main().
/* eslint-disable @typescript-eslint/no-unused-vars -- the globals here are used by a/ and b/mockup.html */
const TAU = Math.PI * 2;
const ACC = [232, 134, 84], INK = [244, 241, 234];
const Q = new URLSearchParams(location.search);
const STATE = Q.get("state") || "idle";
const P = parseFloat(Q.get("p") || "0");
const W = innerWidth, H = innerHeight, MOBILE = W < 700;
const cl = (x) => Math.max(0, Math.min(1, x));
const sm = (x) => { x = cl(x); return x * x * (3 - 2 * x); };
const lerp = (a, b, t) => a + (b - a) * t;

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// the same ramble in both options
const DATA = {
  count: "Since 07:40 yesterday: 3 need you, 2 in flight, 7 done.",
  // the five PRODUCT.md goal numbers; phones show the two accuracy goals (a decision for the owner)
  stats: "Right repo 96% · Right draft 88% · Catch up 3.1s · To drafts 6.2s · Tokens 1,140",
  statsShort: "Right repo 96% · Right draft 88%",
  repos: ["airmouse", "radar", "ramble", "minaara-landing", "portfolio-website", "cv", "herdr-mods", "dotfiles"],
  focus: ["airmouse", "radar"],
  transcript: "so the hand thing, the cursor jumps when I pinch, it should smooth it out. Oh and also for air mouse add a calibration",
  segments: [
    { text: "The hand thing: the cursor jumps when I pinch. Smooth it out.", scores: [["airmouse", 0.82], ["radar", 0.06], ["ramble", 0.03]] },
    { text: "For airmouse, add a calibration screen.", scores: [["airmouse", 0.91], ["ramble", 0.05], ["radar", 0.02]] },
    { text: "Radar issue 12: the sweep is too fast. Make it slower.", scores: [["radar", 0.88], ["airmouse", 0.04], ["cv", 0.01]] },
  ],
  drafts: [
    { n: 1, repo: "airmouse", kind: "New issue", title: "Smooth the cursor while pinching", body: "The cursor jumps when a pinch starts. Wanted: the cursor holds still through the pinch and moves smoothly after it." },
    { n: 2, repo: "airmouse", kind: "New issue", title: "Add a calibration screen", body: "There is no way to fit the hand range to the screen. Wanted: a short calibration step on first run and from settings." },
    { n: 3, repo: "radar", kind: "Comment on #12", title: "Slow the sweep down", body: "The sweep is too fast to follow. Wanted: a slower sweep, about half the current speed." },
  ],
  readback: "3 drafts: 2 for airmouse, 1 for radar. File them?",
  // the update playing: the first Needs you item, in the spec's template
  spoken: "1. airmouse: PR 28, ‘Add pinch to click’, is waiting for your review.",
  // the GLOSSARY's stages, in order; the mid-split stills stand at repo matching
  stages: [
    ["Transcription", "1.9s", "42 words"],
    ["Cleaning", "12ms", "9 fillers cut"],
    ["Splitting", "4ms", "3 segments"],
    ["Repo matching", "…", ""],
    ["Issue matching", "", ""],
    ["Drafting", "", ""],
    ["Speech", "", ""],
  ],
};

// timeline for the motion frames: p in [0, 7]
//  0-1 listening, 1-1.6 transcribing, 1.6-2.6 splitting, 2.6-3.6 matching, 3.6-4.6 drafting, 4.6-6 settling back,
//  6-7 speaking the read-back
// Orange means "you're being heard": it fades out over 0.4s when listening stops, down to the idle ember (EMBER).
const EMBER = 0.28;
function phase(state, p) {
  if (state === "idle" || state === "how") return { amp: 0.02, heat: EMBER, m: 0, c: 0, speak: 0, label: "" };
  if (state === "listening") return { amp: 0.85, heat: 1, m: 0, c: 0, speak: 0, label: "Listening" };
  if (state === "speaking") return { amp: 0, heat: EMBER, m: 0, c: 0, speak: 0.75, label: "Needs you" };
  if (state === "split") p = 3.15;
  if (state === "review") return { amp: 0.04, heat: EMBER, m: 0, c: 0, speak: 0, label: "Ready to file" };
  const amp = p < 1 ? 0.85 : 0.85 * (1 - sm((p - 1) / 0.35));
  const heat = p < 1 ? 1 : lerp(1, EMBER, sm((p - 1) / 0.4));
  const speak = 0.75 * sm((p - 6) / 0.3);
  const m = sm((p - 1.5) / 1.1) * (1 - sm((p - 4.7) / 1.1));
  const c = sm((p - 3.6) / 0.9) * (1 - sm((p - 4.7) / 0.9));
  const label = p < 1 ? "Listening" : p < 1.6 ? "Transcribing" : p < 2.6 ? "Splitting"
    : p < 3.6 ? "Matching repos" : p < 4.6 ? "Drafting" : "Ready to file";
  return { amp, heat, m, c, speak, label, p };
}

// hologram particles are ink: orange only while the fade from listening is still running
const holoHot = (q, ph) => q.j < cl((ph.heat - EMBER) / (1 - EMBER)) * 0.93;
// the motion frames open the review panel as the ring settles (0 before p=4.8, 1 from p=5.6)
const reviewIn = (state, ph) => (state === "review" ? 1 : state === "motion" ? sm(((ph.p || 0) - 4.8) / 0.8) : 0);

function makeParticles(n, seed) {
  const r = rng(seed), out = [];
  for (let i = 0; i < n; i++) out.push({ i, u: r() * TAU, v: r() * TAU, j: r(), j2: r(), j3: r(), j4: r() });
  return out;
}

// a point on the twisted ring, pushed outward by the voice
// speaking: ordered waves travel round the ring in ink, where listening stirs it into orange noise
const speakWave = (q, t) => Math.sin(6 * q.u - 5 * t) * (0.6 + 0.4 * Math.sin(2 * q.u + t));
function ringPoint(q, t, amp, speak = 0) {
  const tw = 1.5 * q.u + 0.2 * t;
  const a = 0.3 * (1 + 0.2 * Math.sin(3 * q.u + 0.5 * t)), b = 0.11;
  let lx = a * Math.cos(q.v), lz = b * Math.sin(q.v);
  const ct = Math.cos(tw), st = Math.sin(tw);
  let x1 = lx * ct - lz * st, z1 = lx * st + lz * ct;
  const n = Math.sin(4 * q.u + 3.1 * t + q.j * 6) * Math.sin(3 * q.v - 2.3 * t) + (q.j2 - 0.5) * 0.7;
  const spark = q.j3 > 0.965 ? 1.4 * q.j4 : 0;
  const push = amp * (0.75 * n + spark);
  const wave = speak * speakWave(q, t);
  x1 *= 1 + push + 0.55 * wave; z1 *= 1 + push + 0.55 * wave;
  const R = 1 + x1 + amp * 0.05 * Math.sin(9 * q.u + 4 * t) + 0.07 * wave;
  return [R * Math.cos(q.u), R * Math.sin(q.u), z1];
}

function viewOf(o) {
  return { cx: o.cx, cy: o.cy, S: o.S, spin: o.spin ?? 0.6, tilt: o.tilt ?? 1.08, yaw: o.yaw ?? -0.18 };
}
function project(pt, v) {
  const [x, y, z] = pt;
  const cs = Math.cos(v.spin), sn = Math.sin(v.spin);
  const X = x * cs - y * sn, Y = x * sn + y * cs;
  const ct = Math.cos(v.tilt), st = Math.sin(v.tilt);
  const Y2 = Y * ct - z * st, Z2 = Y * st + z * ct;
  const cy = Math.cos(v.yaw), sy = Math.sin(v.yaw);
  const X3 = X * cy + Z2 * sy, Z3 = -X * sy + Z2 * cy;
  const f = 4 / (4 + Z3);
  return [v.cx + X3 * v.S * f, v.cy + Y2 * v.S * f, Z3, f];
}

// draw a list of {x, y, a, hot, s} with an additive glow
function drawParticles(ctx, pts) {
  const dpr = devicePixelRatio || 1;
  const off = document.createElement("canvas");
  off.width = ctx.canvas.width; off.height = ctx.canvas.height;
  const o = off.getContext("2d");
  o.globalCompositeOperation = "lighter";
  const hot = `rgb(${ACC})`, ink = `rgb(${INK})`;
  for (const p of pts) {
    if (p.a <= 0.01) continue;
    o.globalAlpha = Math.min(1, p.a);
    o.fillStyle = p.hot ? hot : ink;
    const s = (p.s || 1.3) * dpr;
    o.fillRect(p.x * dpr - s / 2, p.y * dpr - s / 2, s, s);
  }
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.filter = `blur(${16 * dpr}px)`; ctx.globalAlpha = 0.9; ctx.drawImage(off, 0, 0);
  ctx.filter = `blur(${4 * dpr}px)`; ctx.globalAlpha = 0.6; ctx.drawImage(off, 0, 0);
  ctx.filter = "none"; ctx.globalAlpha = 1; ctx.drawImage(off, 0, 0);
  ctx.restore();
}

function setupCanvas(h) {
  const c = document.getElementById("c"), dpr = devicePixelRatio || 1;
  c.width = W * dpr; c.height = (h || H) * dpr; c.style.width = W + "px"; c.style.height = (h || H) + "px";
  return c.getContext("2d");
}

function grain() {
  const g = document.createElement("canvas");
  g.width = g.height = 256;
  const x = g.getContext("2d"), img = x.createImageData(256, 256), r = rng(7);
  for (let i = 0; i < img.data.length; i += 4) { img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = r() * 255 * 0.09; }
  x.putImageData(img, 0, 0);
  document.getElementById("grain").style.backgroundImage = `url(${g.toDataURL()})`;
}

// ring particles as screen points; returns per-particle screen coords so options can morph them
function ringScreen(parts, view, ph, t) {
  const dens = Math.max(0.28, Math.min(1, (view.S / 160) ** 1.6));
  return parts.map((q) => {
    const s = project(ringPoint(q, t, ph.amp, ph.speak), view);
    const depth = cl(0.55 - s[2] * 0.6);
    const band = 1 + 0.9 * (ph.speak || 0) * Math.max(0, speakWave(q, t));
    return { x: s[0], y: s[1], a: dens * band * (0.18 + 0.5 * depth) * (0.75 + 0.5 * ph.amp), hot: q.j < ph.heat * 0.85 + 0.08, s: 1.2 + 0.5 * s[3] };
  });
}

const bar = (v, w, hot) => `<span class="bar${hot ? " hot" : ""}" style="width:${w}px"><i style="width:${Math.round(v * w)}px"></i></span>`;
const scoreGrid = (scores, w = 72) => `<div class="scores">${scores.map(([r, v], k) =>
  `<span class="mono ${k ? "i40" : "i100"}">${r}</span>${bar(v, w, k === 0)}<span class="mono ${k ? "i40" : "i80"}">${v.toFixed(2)}</span>`).join("")}</div>`;
// watched repos as plain text: focused ones in full ink, the rest muted, groups split by hairlines
const repoStrip = (max, compact) => {
  const sep = '<span class="vsep"></span>';
  const focus = DATA.focus.map((r) => `<span class="i100">${r}</span>`).join("&nbsp;&nbsp;");
  const rest = DATA.repos.filter((r) => !DATA.focus.includes(r)).slice(0, max - DATA.focus.length).map((r) => `<span class="i40">${r}</span>`).join("&nbsp;&nbsp;");
  return `${compact ? "" : `<span class="i40">Watching 14</span>${sep}`}<span class="i40">Focus</span>&nbsp;&nbsp;${focus}${sep}${rest}${rest ? "&nbsp;&nbsp;" : ""}<span class="i40">+${14 - max}</span>`;
};

// How it works, shared content
const HOW = {
  stages: ["Transcription", "Cleaning", "Splitting", "Repo matching", "Issue matching", "Drafting", "Speech"],
  explain: "Ramble turns each word into a sound-alike code, so “air mouse” and “airmouse” share one. It compares the codes with each repo’s words: its name, description, README title, glossary and your nicknames. Every match adds to that repo’s score. The top repo wins when it reaches 0.6 and leads by 0.2. Otherwise the drafting call decides, and Ramble asks you if it can’t.",
  rows: [
    ["hand thing", "HNT 0NK", "your nickname", [0.4, 0, 0]],
    ["cursor", "KRSR", "airmouse README", [0.18, 0, 0.03]],
    ["pinch", "PNX", "airmouse glossary", [0.16, 0, 0]],
    ["smooth", "SM0", "airmouse description", [0.08, 0.02, 0]],
    ["jumps", "JMPS", "radar glossary", [0, 0.04, 0]],
  ],
  repos: ["airmouse", "radar", "ramble"],
  sums: [0.82, 0.06, 0.03],
  verdict: "Clear winner: airmouse at 0.82, 0.76 ahead of radar",
};
const fmt = (v) => (v ? v.toFixed(2) : "–");

// the page's layers: particles, the type over them, then the grain
document.body.insertAdjacentHTML("afterbegin", '<canvas id="c"></canvas><div id="ui"></div><div id="grain"></div>');

// one stage row: done in 80% ink, the current one in full ink behind a hairline mark, the rest muted
function stageRow([name, time], k, active, h = 40) {
  const cls = k < active ? "i80" : k === active ? "i100" : "i40";
  return `<div class="row hb" style="height:${h}px;justify-content:space-between"><span class="mono ${cls}">${k === active ? '<span class="mark"></span>' : ""}${name}</span><span class="mono i40">${k <= active ? time : ""}</span></div>`;
}

// How it works: the header and the stage list (a column on desktop, stacked above the content on phones)
function howHeader() {
  return `<header class="row hb" style="height:${MOBILE ? 48 : 56}px;padding:0 ${MOBILE ? 16 : 32}px;gap:24px"><span class="mono l">← Back to Ramble</span><span style="flex:1"></span><span class="mono i40">${MOBILE ? "Esc" : "How it works · Esc to go back"}</span></header>`;
}
function howStageList() {
  const rows = HOW.stages.map((n, k) => `<div class="row hb" style="height:${MOBILE ? 40 : 44}px;gap:12px"><span class="mono i40">${k + 1}</span><span class="mono ${k === 3 ? "i100" : "i60"}">${k === 3 ? '<span class="mark"></span>' : ""}${n}</span></div>`).join("");
  return MOBILE
    ? `<nav class="hb" style="padding:16px 16px 8px"><div class="mono i40" style="margin-bottom:8px">Stages</div><div class="ht">${rows}</div></nav>`
    : `<aside class="hr" style="flex:0 0 264px;padding:28px 24px;align-self:stretch;min-height:calc(100vh - 56px)"><div class="mono i40" style="margin-bottom:10px">Stages</div><div class="ht">${rows}</div></aside>`;
}

// the update while it plays: the full list stays on screen, the item being read is marked (spec templates)
const UPDATE = [
  ["Needs you", [
    "1. airmouse: PR 28, ‘Add pinch to click’, is waiting for your review.",
    "2. radar: plan PR 9 has 2 decisions for you.",
    "3. minaara-landing: CI is failing on main.",
  ]],
  ["In flight", [
    "ramble: an agent is working on issue 33, ‘Show the update’.",
    "airmouse: an agent is working on issue 30, ‘Fit the hand range’.",
  ]],
  ["Done", [
    "radar: merged ‘Slow the sweep’.", "cv: merged ‘Fix the dates’.", "ramble: merged ‘Speak sentences with macOS say’.",
    "herdr-mods: merged ‘Status band colours’.", "portfolio-website: merged ‘Add a case study’.", "dotfiles: merged ‘Shorter prompt’.",
    "ramble: merged ‘Run the UI checks in CI’.",
  ]],
];
function updatePart(k, first = k === 0) {
  const [name, items] = UPDATE[k];
  const rows = items.map((t, i) => {
    const now = k === 0 && i === 0;
    const color = now ? "var(--ink)" : k === 2 ? "var(--ink-40)" : "var(--ink-60)";
    return `<div style="padding:${k === 2 ? "3px 0" : "6px 0"};font-size:16px;line-height:1.45;color:${color}">${now ? '<span class="mark"></span>' : ""}${t}</div>`;
  }).join("");
  return `<div class="row ht" style="justify-content:space-between;height:34px;margin-top:${first ? 0 : 10}px"><span class="mono i80">${name}</span><span class="mono i40">${items.length}</span></div>${rows}`;
}
const updateList = () => [0, 1, 2].map(updatePart).join("");
