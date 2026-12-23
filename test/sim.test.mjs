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

test('the globe holds every required asset', () => {
  const { scene } = makeSim('assets');
  const kinds = new Set(scene.props.map((p) => p.kind));
  for (const k of ['tree', 'nativity', 'snowman', 'reindeer', 'gift', 'person', 'rabbit', 'fox', 'robin']) {
    assert.ok(kinds.has(k), `missing ${k}`);
  }
  assert.ok(scene.props.filter((p) => p.kind === 'gift').length >= 3);
  assert.ok(scene.props.filter((p) => p.kind === 'person').length >= 2);
});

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

test('different seeds give different scenes', () => {
  const a = makeSim('one').scene;
  const b = makeSim('two').scene;
  const pa = a.props.map((p) => p.kind + p.anchor[0].toFixed(3)).join('|');
  const pb = b.props.map((p) => p.kind + p.anchor[0].toFixed(3)).join('|');
  assert.notEqual(pa, pb);
});
