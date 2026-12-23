import test from 'node:test';
import assert from 'node:assert/strict';

import { buildScene } from '../src/scene.js';
import { SnowGlobeSim } from '../src/physics.js';
import { makeRng, hashSeed } from '../src/rng.js';

const DT = 1 / 90;

function makeSim(seed = 'unit-test', count = 320) {
  const scene = buildScene(seed);
  const sim = new SnowGlobeSim({
    radius: scene.R,
    heightAt: scene.terrain.heightAt,
    terrainRadius: scene.terrain.radius,
    count,
    rng: makeRng(hashSeed(seed + '::snow')),
    props: scene.props,
  });
  return { scene, sim };
}

function run(sim, seconds, each) {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) {
    sim.step(DT);
    if (each) each(i);
  }
}

test('layout keeps props on the snow and apart from each other', () => {
  for (const seed of ['a', 'b', 'c', 'd', 'e']) {
    const { scene } = makeSim(seed);
    const h = scene.terrain.heightAt;
    for (const p of scene.props) {
      const [x, , z] = p.anchor;
      assert.ok(Math.abs(p.anchor[1] - h(x, z)) < 1e-9, 'base must sit on the snowfield');
      assert.ok(Math.hypot(x, z) < 0.6, `prop ${p.kind} outside the snowfield`);
      assert.ok(Math.hypot(...p.p) < scene.R, `prop ${p.kind} starts outside the glass`);
      const baseOffset = p.mesh.center[1] - p.mesh.height / 2;
      assert.ok(Math.abs(baseOffset) < 0.004, `${p.kind} base is ${baseOffset.toFixed(4)} off the snow`);
    }
    for (let i = 0; i < scene.props.length; i++) {
      for (let j = i + 1; j < scene.props.length; j++) {
        const a = scene.props[i], b = scene.props[j];
        const d = Math.hypot(a.anchor[0] - b.anchor[0], a.anchor[2] - b.anchor[2]);
        assert.ok(d > (a.foot + b.foot) * 0.8, `${a.kind} overlaps ${b.kind} in seed ${seed}`);
      }
    }
  }
});

test('snow is banked thick against the glass, not sunk into the collar', () => {
  // The collar's inner lip tops out at y = -0.585. If the field dives below
  // that at the rim, the base reads as a wooden trough with a dark hole
  // behind it instead of a floor filled with snow.
  const LIP = -0.585;
  for (const seed of ['rim-a', 'rim-b', 'rim-c', 'rim-d']) {
    const { scene } = makeSim(seed);
    const h = scene.terrain.heightAt;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const rim = h(Math.cos(a) * 0.665, Math.sin(a) * 0.665);
      assert.ok(rim > LIP + 0.01,
        `${seed}: the rim banks to ${rim.toFixed(3)}, below the collar lip`);
      const trough = h(Math.cos(a) * 0.42, Math.sin(a) * 0.42);
      assert.ok(rim > trough + 0.02,
        `${seed}: the field does not climb toward the glass (${trough.toFixed(3)} -> ${rim.toFixed(3)})`);
    }
    // and its outer edge still tucks away under the collar's top face
    assert.ok(h(0.742, 0) < -0.652 && h(0, -0.742) < -0.652,
      'the rim must tuck into the collar rather than float over it');
  }
});

test('every mesh is finite, closed enough to draw, and flat-shaded', () => {
  const { scene } = makeSim('mesh');
  let tris = 0;
  const check = (mesh, label) => {
    assert.equal(mesh.positions.length, mesh.count * 9, `${label} stride`);
    assert.ok(mesh.count > 0, `${label} empty`);
    tris += mesh.count / 3;
    for (let i = 0; i < mesh.positions.length; i++) {
      assert.ok(Number.isFinite(mesh.positions[i]), `${label} non-finite vertex`);
    }
    for (let i = 0; i < mesh.positions.length; i += 9) {
      const nx = mesh.positions[i + 3], ny = mesh.positions[i + 4], nz = mesh.positions[i + 5];
      const l = Math.hypot(nx, ny, nz);
      assert.ok(Math.abs(l - 1) < 1e-5, `${label} normal length ${l}`);
    }
    assert.ok(mesh.radius > 0 && mesh.radius < 1.1);
  };
  check(scene.terrain.mesh, 'terrain');
  check(scene.base, 'base');
  check(scene.glass, 'glass');
  for (const p of scene.props) check(p.mesh, p.kind);
  assert.ok(tris < 30000, `triangle budget: ${tris}`);
});

test('same seed replays bit-identically', () => {
  const a = makeSim('determinism');
  const b = makeSim('determinism');
  run(a.sim, 0.6);
  run(b.sim, 0.6);
  a.sim.shake(1.1);
  b.sim.shake(1.1);
  run(a.sim, 3);
  run(b.sim, 3);
  for (let i = 0; i < a.sim.pos.length; i++) {
    assert.equal(a.sim.pos[i], b.sim.pos[i], 'snow diverged for the same seed');
  }
  for (let i = 0; i < a.scene.props.length; i++) {
    const pa = a.scene.props[i], pb = b.scene.props[i];
    for (let k = 0; k < 3; k++) {
      assert.equal(pa.p[k], pb.p[k], `prop ${pa.kind} diverged for the same seed`);
    }
  }
});

test('snow settles under gravity when the globe is left alone', () => {
  const { sim, scene } = makeSim('settle');
  const y0 = sim.meanY();
  run(sim, 30);
  assert.ok(sim.restingFraction() > 0.8, `only ${sim.restingFraction().toFixed(2)} settled`);
  assert.ok(sim.maxSpeed() < 0.06, `max speed ${sim.maxSpeed().toFixed(3)}`);
  assert.ok(sim.meanY() < y0 + 0.02, 'snow drifted upward with no forcing');
  for (let i = 0; i < sim.count; i++) {
    const o = i * 3;
    assert.ok(sim.pos[o + 1] > scene.terrain.heightAt(sim.pos[o], sim.pos[o + 2]) - 0.01);
  }
});

test('a shake stirs the snow, lifts it, and then decays', () => {
  const { sim } = makeSim('shake');
  run(sim, 12);
  const ke0 = sim.kinetic();
  const y0 = sim.meanY();
  assert.ok(ke0 < 0.5, 'starts calm');

  sim.shake(1);
  assert.ok(sim.restingFraction() === 0, 'shake must lift the settled snow');
  run(sim, 0.9);
  const kePeak = sim.kinetic();
  assert.ok(kePeak > 40, `shake barely moved anything: KE ${kePeak.toFixed(1)}`);
  assert.ok(sim.maxSpeed() > 0.8, `particles too slow: ${sim.maxSpeed().toFixed(2)}`);
  assert.ok(sim.meanY() > y0 + 0.005, 'the swirl never lifted the snow off the ground');

  run(sim, 6);
  const keLater = sim.kinetic();
  assert.ok(keLater < kePeak * 0.2, `vortex failed to decay: ${kePeak.toFixed(1)} -> ${keLater.toFixed(1)}`);
  assert.ok(sim.maxSpeed() < 0.5);
  run(sim, 14);
  assert.ok(sim.restingFraction() > 0.75, 'snow never came back to rest');
});

test('nothing ever escapes the glass', () => {
  const { sim } = makeSim('containment');
  let worst = 0;
  run(sim, 26, (i) => {
    if (i % 12) return;
    worst = Math.max(worst, Math.hypot(
      sim.pos[0], sim.pos[1], sim.pos[2],
    ));
    assert.equal(sim.outsideCount(), 0, 'a flake left the globe');
    sim.shake(0.55);
  });
  assert.ok(worst <= sim.R + 1e-6);
});

test('loose gifts and animals tumble, stay inside, and land again', () => {
  const { scene, sim } = makeSim('props');
  const loose = scene.props.filter((p) => p.loose);
  assert.ok(loose.length >= 4, 'need loose props to stir');
  const start = loose.map((p) => p.p.slice());

  sim.shake(1.6);
  run(sim, 1.2);
  const moved = loose.filter((p, i) => Math.hypot(p.p[0] - start[i][0], p.p[1] - start[i][1], p.p[2] - start[i][2]) > 0.01);
  assert.ok(moved.length >= Math.ceil(loose.length / 2), 'the shake did not dislodge the loose props');
  for (const p of loose) {
    assert.ok(Math.hypot(p.p[0], p.p[1], p.p[2]) <= scene.R + 1e-6, `${p.kind} left the glass`);
  }

  run(sim, 8);
  for (const p of loose) {
    const floor = scene.terrain.heightAt(p.p[0], p.p[2]);
    assert.ok(p.p[1] > floor - 0.01, `${p.kind} sank through the snow`);
  }
  assert.ok(loose.filter((p) => p.grounded).length >= loose.length - 1, 'loose props never settled');
});

test('a hand dragged across the glass stirs the snow like a shake', () => {
  const { sim } = makeSim('stir');
  run(sim, 20);
  const settled = sim.restingFraction();
  assert.ok(settled > 0.75, `the globe never settled: ${settled.toFixed(2)}`);

  // a fingertip resting on the glass writes almost nothing
  sim.stir([0, 1, 0], 0.01);
  assert.equal(sim.restingFraction(), settled, 'a caress must not lift the floor');
  assert.ok(sim.maxSpeed() < 0.05, 'a caress must not set the flurry moving');

  // one sweep of the hand: torque about n x drag, so the fluid under the
  // finger travels the way the finger did (dragging right spins about +y,
  // which pushes the front of the globe to +x).
  const axis = [0, 1, 0];
  for (let i = 0; i < 24; i++) sim.stir(axis, 0.12);
  assert.ok(sim.restingFraction() < 0.2,
    `the sweep left ${sim.restingFraction().toFixed(2)} of the snow asleep`);
  const u = [0, 0, 0];
  sim.fluidAt(0, 0, 0.9, u);
  assert.ok(u[0] > 0.3,
    `drag right must push the front of the fluid right, got ${u[0].toFixed(2)}`);

  run(sim, 1);
  const kePeak = sim.kinetic();
  assert.ok(kePeak > 40, `the hand barely moved the snow: KE ${kePeak.toFixed(1)}`);
  run(sim, 8);
  assert.ok(sim.kinetic() < kePeak * 0.2, 'the stir never decayed');
  run(sim, 20);
  assert.ok(sim.restingFraction() > 0.7, 'the snow never settled again after the drag');

  // and a long drag cannot outrun the vortex clamp
  for (let i = 0; i < 80; i++) sim.stir([1, 0, 0], 0.4);
  assert.ok(Math.hypot(...sim.omega) <= 10 + 1e-6, 'stirring bypassed the speed cap');
});

test('the globe is filled densely enough to read as snow', () => {
  const scene = buildScene('dense');
  assert.ok(scene.snowCount >= 2400, `only ${scene.snowCount} flakes`);
  const sim = new SnowGlobeSim({
    radius: scene.R,
    heightAt: scene.terrain.heightAt,
    terrainRadius: scene.terrain.radius,
    count: scene.snowCount,
    rng: makeRng(hashSeed('dense::snow')),
    props: scene.props,
  });
  assert.ok(sim.count < 16000, 'must fit one 16-bit sprite index buffer');
  sim.shake(1.3);
  for (let i = 0; i < 90 * 6; i++) {
    sim.step(DT);
    if (i % 15 === 0) assert.equal(sim.outsideCount(), 0, 'a flake left the globe');
  }
  assert.ok(sim.restingFraction() < 0.98, 'the whole flurry never moved');
});

test('coarse flakes sink faster than fine ones', () => {
  // Sampled at half a second: by two seconds the coarse flakes have landed and
  // dropped out of the sample, which hides the very effect being measured.
  const { sim } = makeSim('drag-sort', 900);
  run(sim, 0.5);
  let big = 0, nBig = 0, fine = 0, nFine = 0;
  for (let i = 0; i < sim.count; i++) {
    if (sim.resting[i]) continue;
    const down = -sim.vel[i * 3 + 1];
    if (sim.size[i] > 0.009) { big += down; nBig++; }
    else if (sim.size[i] < 0.0068) { fine += down; nFine++; }
  }
  assert.ok(nBig > 40 && nFine > 40, `not enough flakes in the size buckets: ${nBig}/${nFine}`);
  const vBig = big / nBig, vFine = fine / nFine;
  assert.ok(vBig > vFine * 1.08,
    `fall speed should follow size: ${vFine.toFixed(3)} fine vs ${vBig.toFixed(3)} coarse`);
});

test('different seeds give different scenes', () => {
  const a = makeSim('one').scene;
  const b = makeSim('two').scene;
  const pa = a.props.map((p) => p.kind + p.anchor[0].toFixed(3)).join('|');
  const pb = b.props.map((p) => p.kind + p.anchor[0].toFixed(3)).join('|');
  assert.notEqual(pa, pb);
});

test('the cast is rolled per seed, with every kind of hero reachable', () => {
  const HEROES = ['tree', 'snowman', 'church', 'cottage', 'nativity', 'cardinal', 'dove', 'reindeer'];
  const seeds = [];
  for (let i = 0; i < 32; i++) seeds.push('cast-' + i);
  const heroCounts = Object.fromEntries(HEROES.map((k) => [k, 0]));
  const casts = new Set();
  let soloHeroes = 0;
  for (const seed of seeds) {
    const scene = buildScene(seed);
    const heroes = scene.props.filter((p) => HEROES.includes(p.kind)).map((p) => p.kind);
    assert.ok(heroes.length >= 1, `${seed} has no hero piece at all`);
    assert.ok(heroes.length <= 3, `${seed} has ${heroes.length} hero pieces`);
    if (heroes.length === 1) soloHeroes++;
    for (const k of heroes) heroCounts[k]++;
    casts.add(heroes.slice().sort().join('+'));
    // the small loose pieces give the shake something to throw around
    assert.ok(scene.props.filter((p) => p.loose).length >= 3, `${seed} has too few loose pieces`);
  }
  assert.ok(soloHeroes >= 3, `only ${soloHeroes} seeds are a single hero piece`);
  for (const k of HEROES) assert.ok(heroCounts[k] > 0, `${k} never appears in ${seeds.length} seeds`);
  assert.ok(casts.size >= 10, `only ${casts.size} distinct casts over ${seeds.length} seeds`);
  const noTree = [...casts].filter((c) => !c.split('+').includes('tree'));
  const noSnowman = [...casts].filter((c) => !c.split('+').includes('snowman'));
  assert.ok(noTree.length > 0 && noSnowman.length > 0,
    'every cast holds a tree or a snowman, so the roll is not really free');
});
