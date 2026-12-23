import { buildScene } from './scene.js';
import { SnowGlobeSim } from './physics.js';
import { Renderer } from './renderer.js';
import { hashSeed, makeRng, randomSeed, seedLabel } from './rng.js';
import { clamp } from './mathx.js';

const canvas = document.getElementById('globe');
const stage = document.getElementById('stage');
const seedText = document.getElementById('seed');
const shakeBtn = document.getElementById('shake');
const newBtn = document.getElementById('new');
const modeBtns = {
  camera: document.getElementById('mode-camera'),
  stir: document.getElementById('mode-stir'),
};
const hint = document.getElementById('hint');
const fallback = document.getElementById('fallback');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = window.matchMedia('(pointer: coarse)').matches;

function beacon(text) {
  try {
    fetch('__log', { method: 'POST', keepalive: true, body: 'snowglobe ' + text }).catch(() => {});
  } catch (_) { /* diagnostics must never break the page */ }
}

const params = new URLSearchParams(location.search);
let seed = seedLabel(params.get('seed') || '') || randomSeed();

let renderer = null;
let scene = null;
let sim = null;

const cam = {
  yaw: 0.02,
  pitch: 0.07,
  zoom: 1,
  dist: 3.4,
  autoRotate: !reduceMotion,
  lastTouch: -10,
};

const pointers = new Map();
let pinchDist = 0;
let dragging = false;
let dragMoved = 0;
let dragStart = 0;
let lastTap = 0;

// What a drag does: orbit the camera, or grab the glass and stir the snow.
// The sway is the grab itself — the view leans with the hand, then springs back.
let mode = 'camera';
let grabbed = false;
const sway = { x: 0, y: 0 };

// ---------------------------------------------------------------------------

function fitDistance(aspect) {
  const half = Math.tan((40 * Math.PI) / 180 / 2);
  const dH = 2.42 / (2 * half);
  const dW = 2.14 / (2 * half * Math.max(aspect, 0.32));
  return Math.max(dH, Math.min(dW, 7.4));
}

// The frame budget decides the render resolution, not the device: a GPU that
// cannot fill 2.7 MP at 10 fps gets a smaller buffer and more snow instead.
// `?res=1` pins it for an A/B.
const resOverride = Number.parseFloat(params.get('res') || '');
const adaptive = !(Number.isFinite(resOverride) && resOverride > 0);
let resScale = adaptive ? 1 : resOverride;
let frameEma = 1 / 60;
let lastAdjust = 0;

function renderDpr() {
  const base = Math.min(window.devicePixelRatio || 1, 1.5);
  return Math.max(0.55, base * resScale);
}

function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setViewport(w, h, renderDpr());
  cam.dist = fitDistance(w / h) * cam.zoom;
}

function attachSeed(next, initial = false) {
  seed = next;
  seedText.textContent = seed;
  document.title = `Snow Globe · ${seed}`;
  const url = new URL(location.href);
  url.searchParams.set('seed', seed);
  history.replaceState(null, '', url);

  scene = buildScene(seed);
  const rng = makeRng(hashSeed(seed + '::snow'));
  sim = new SnowGlobeSim({
    radius: scene.R,
    heightAt: scene.terrain.heightAt,
    terrainRadius: scene.terrain.radius,
    count: scene.snowCount,
    rng,
    props: scene.props,
  });
  renderer.setScene(scene);
  cam.pitch = 0.07;
  cam.zoom = 1;
  resize();
  if (!initial && !reduceMotion) sim.shake(0.85);
}

function shake(power = 1.1) {
  if (!sim) return;
  sim.shake(power);
  shakeBtn.classList.remove('is-shaking');
  // restart the pulse animation
  void shakeBtn.offsetWidth;
  shakeBtn.classList.add('is-shaking');
  setTimeout(() => shakeBtn.classList.remove('is-shaking'), 420);
}

const HINTS = {
  camera: coarse
    ? 'Drag to orbit · pinch to zoom · shake your phone'
    : 'Drag to orbit · scroll to zoom · Space to shake',
  stir: coarse
    ? 'Drag the glass to stir the snow · pinch to zoom · tap to shake'
    : 'Drag the glass to stir the snow · scroll to zoom · tap to shake',
};

function setMode(next) {
  mode = next === 'stir' ? 'stir' : 'camera';
  for (const name in modeBtns) {
    const on = name === mode;
    modeBtns[name].classList.toggle('is-on', on);
    modeBtns[name].setAttribute('aria-pressed', String(on));
  }
  hint.textContent = HINTS[mode];
  if (mode === 'camera') { sway.x = 0; sway.y = 0; }
}

// Pixels per globe radius at the current framing: the sphere sits on the
// camera target, so its projected half-width is tan(asin(1/dist))/tan(fov/2).
function pxPerRadius() {
  const half = Math.tan((40 * Math.PI) / 180 / 2);
  const ang = Math.asin(Math.min(1, 1 / Math.max(cam.dist, 1.001)));
  return Math.max(48, (Math.tan(ang) / half) * (stage.clientHeight * 0.5));
}

function onGlobe(p) {
  const d = Math.hypot(p.x - stage.clientWidth / 2, p.y - stage.clientHeight / 2);
  return d < pxPerRadius() * 1.12;
}

// The finger drags the glass and the fluid under it goes along, which is a
// torque about the axis the drag swings around (n x drag, n = globe to eye).
// A drag straight across the globe therefore stirs like a hand shake, and
// back-and-forth drags add up.
function stirBy(dxPx, dyPx) {
  if (!sim) return;
  const px = pxPerRadius();
  const sx = dxPx / px;
  const sy = -dyPx / px;
  const travel = Math.hypot(sx, sy);
  if (!(travel > 0.0015)) return;

  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const cy = Math.cos(cam.yaw), syw = Math.sin(cam.yaw);
  const n = [syw * cp, sp, cy * cp];       // globe -> eye
  const r = [cy, 0, -syw];                 // screen right
  const u = [-sp * syw, cp, -sp * cy];     // screen up
  const fx = r[0] * sx + u[0] * sy;
  const fy = r[1] * sx + u[1] * sy;
  const fz = r[2] * sx + u[2] * sy;
  const ax = n[1] * fz - n[2] * fy;
  const ay = n[2] * fx - n[0] * fz;
  const az = n[0] * fy - n[1] * fx;
  const al = Math.hypot(ax, ay, az) || 1;
  sim.stir([ax / al, ay / al, az / al], travel);

  sway.x = clamp(sway.x - dxPx * 0.00085, -0.05, 0.05);
  sway.y = clamp(sway.y - dyPx * 0.00085, -0.05, 0.05);
}

// ---------------------------------------------------------------------------
// input

function pointerInfo(e) {
  const r = canvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  const p = pointerInfo(e);
  pointers.set(e.pointerId, p);
  if (pointers.size === 1) {
    dragging = true;
    dragMoved = 0;
    dragStart = performance.now();
    // Stir mode only stirs if the hand lands on the glass itself.
    grabbed = mode === 'stir' && onGlobe(p);
  } else if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
    dragging = false;
    grabbed = false;
  }
  cam.lastTouch = performance.now() / 1000;
});

canvas.addEventListener('pointermove', (e) => {
  const p = pointerInfo(e);
  const prev = pointers.get(e.pointerId);
  if (!prev) return;
  pointers.set(e.pointerId, p);

  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinchDist > 0) {
      cam.zoom = clamp(cam.zoom * (pinchDist / Math.max(d, 1)), 0.7, 1.9);
      cam.dist = fitDistance(stage.clientWidth / stage.clientHeight) * cam.zoom;
    }
    pinchDist = d;
    return;
  }

  if (!dragging) return;
  const dx = p.x - prev.x;
  const dy = p.y - prev.y;
  dragMoved += Math.abs(dx) + Math.abs(dy);
  if (mode === 'stir') {
    if (grabbed) stirBy(dx, dy);
  } else {
    cam.yaw -= dx * 0.0062;
    cam.pitch = clamp(cam.pitch + dy * 0.0045, -0.62, 0.85);
  }
  cam.lastTouch = performance.now() / 1000;
});

function endPointer(e) {
  const p = pointers.get(e.pointerId);
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinchDist = 0;
  if (pointers.size === 0) {
    const quick = performance.now() - dragStart < 340;
    if (dragging && quick && dragMoved < 9 && p) {
      const now = performance.now();
      const big = now - lastTap < 380;
      lastTap = now;
      shake(big ? 1.7 : 0.85);
    }
    dragging = false;
  }
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  cam.zoom = clamp(cam.zoom * (1 + Math.sign(e.deltaY) * 0.09), 0.7, 1.9);
  cam.dist = fitDistance(stage.clientWidth / stage.clientHeight) * cam.zoom;
}, { passive: false });

shakeBtn.addEventListener('click', () => shake(1.25));
newBtn.addEventListener('click', () => {
  attachSeed(randomSeed());
  if (!reduceMotion) shake(0.8);
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    e.preventDefault();
    shake(1.2);
  }
});

// Real shake detection on phones.
let lastMotion = 0;
function onMotion(ev) {
  const a = ev.accelerationIncludingGravity;
  if (!a) return;
  const m = Math.hypot(a.x || 0, a.y || 0, a.z || 0);
  const now = performance.now();
  if (m > 17.5 && now - lastMotion > 320) {
    lastMotion = now;
    shake(clamp((m - 13) / 12, 0.6, 2.1));
  }
}

function enableMotion() {
  if (typeof DeviceMotionEvent === 'undefined') return;
  if (typeof DeviceMotionEvent.requestPermission === 'function') {
    DeviceMotionEvent.requestPermission()
      .then((r) => { if (r === 'granted') window.addEventListener('devicemotion', onMotion); })
      .catch(() => {});
  } else {
    window.addEventListener('devicemotion', onMotion);
  }
}

// ---------------------------------------------------------------------------

let last = performance.now();
let acc = 0;
let frames = 0;
let bootAt = last;
let beatAt = 0;
const FIXED = 1 / 90;

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  acc += dt;
  let steps = 0;
  while (acc >= FIXED && steps < 4) {
    sim.step(FIXED);
    acc -= FIXED;
    steps++;
  }
  if (steps === 4) acc = 0;

  frameEma += (dt - frameEma) * 0.08;
  if (adaptive && now - lastAdjust > 500) {
    if (frameEma > 0.028 && resScale > 0.55) {
      resScale = Math.max(0.55, resScale - 0.12);
      lastAdjust = now;
      resize();
    } else if (frameEma < 0.0145 && resScale < 1) {
      resScale = Math.min(1, resScale + 0.05);
      lastAdjust = now;
      resize();
    }
  }

  const idle = now / 1000 - cam.lastTouch;
  if (cam.autoRotate && !dragging && idle > 3) cam.yaw += dt * 0.055;

  // A grabbed globe leans with the hand and springs back.
  const swayDecay = Math.exp(-6 * dt);
  sway.x *= swayDecay; sway.y *= swayDecay;
  const vyaw = cam.yaw + sway.x;
  const vpitch = cam.pitch + sway.y;

  const cp = Math.cos(vpitch), sp = Math.sin(vpitch);
  const target = [0, -0.045, 0];
  const kick = sim.camKick;
  const wob = kick * 0.018;
  const eye = [
    target[0] + Math.sin(vyaw) * cp * cam.dist + Math.sin(now / 41) * wob,
    target[1] + sp * cam.dist + Math.sin(now / 33 + 1.7) * wob * 1.4,
    target[2] + Math.cos(vyaw) * cp * cam.dist,
  ];
  renderer.camera.eye = eye;
  renderer.camera.target = target;
  renderer.draw(sim, now / 1000, dt);
  frames++;

  if (beatAt && now > beatAt) {
    beatAt = 0;
    const fps = Math.round((frames * 1000) / Math.max(now - bootAt, 1));
    const gl = renderer.gl;
    beacon(`ready seed=${seed} fps=${fps} flakes=${sim.count} scale=${resScale.toFixed(2)} ` +
      `buffer=${gl.drawingBufferWidth}x${gl.drawingBufferHeight} dpr=${window.devicePixelRatio} ` +
      `${innerWidth}x${innerHeight}`);
  }

  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------------------

// CSS flurry behind the glass, generated once.
const flurry = document.querySelector('.flurry');
if (flurry && !reduceMotion) {
  for (let i = 0; i < 20; i++) {
    const s = document.createElement('span');
    const size = 1.4 + Math.random() * 2.4;
    s.style.left = (Math.random() * 100).toFixed(2) + '%';
    s.style.width = s.style.height = size.toFixed(1) + 'px';
    s.style.opacity = (0.18 + Math.random() * 0.45).toFixed(2);
    s.style.animationDuration = (10 + Math.random() * 16).toFixed(1) + 's';
    s.style.animationDelay = (-Math.random() * 24).toFixed(1) + 's';
    s.style.setProperty('--drift', (Math.random() * 140 - 70).toFixed(0) + 'px');
    flurry.appendChild(s);
  }
}

function boot() {
  try {
    renderer = new Renderer(canvas, buildScene(seed));
  } catch (err) {
    console.error(err);
    fallback.hidden = false;
    fallback.textContent = 'This browser could not start WebGL, which the globe needs. ' + (err && err.message ? err.message : '');
    beacon(`error ${err && err.message ? err.message : 'unknown'}`);
    return;
  }
  setMode('camera');
  modeBtns.camera.addEventListener('click', () => setMode('camera'));
  modeBtns.stir.addEventListener('click', () => setMode('stir'));
  attachSeed(seed, true);
  window.addEventListener('resize', resize);
  if (window.ResizeObserver) new ResizeObserver(resize).observe(stage);
  canvas.addEventListener('pointerdown', enableMotion, { once: true });

  if (!reduceMotion) {
    setTimeout(() => sim && sim.shake(0.55), 900);
  }
  bootAt = performance.now();
  beatAt = bootAt + 2600;
  requestAnimationFrame(frame);
}

boot();
