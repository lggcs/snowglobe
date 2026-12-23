// Seeded scene assembly: pick the palette, build the snowfield, then arrange
// the props in a ring around the front of the globe without overlapping.

import { hashSeed, makeRng } from './rng.js';
import { quat, qYaw, TAU } from './mathx.js';
import {
  makePalette, buildTree, buildSnowman, buildNativity, buildReindeer,
  buildGift, buildPerson, buildRabbit, buildFox, buildRobin,
  buildTerrain, buildBase, buildGlass,
} from './assets.js';

const GLASS_RADIUS = 1;

export function buildScene(seed) {
  const rng = makeRng(hashSeed(seed));
  const pal = makePalette(rng);
  const terrain = buildTerrain(rng, pal, GLASS_RADIUS);
  const base = buildBase(rng, pal);
  const glass = buildGlass(GLASS_RADIUS);
  const heightAt = terrain.heightAt;

  const props = [];
  const anchors = [];
  const lights = [];

  const addProp = (kind, mesh, angle, radius, o = {}, clearance = 0.9) => {
    const foot = o.foot ?? 0.09;
    const x = Math.sin(angle) * radius;
    const z = Math.cos(angle) * radius;
    for (const a of anchors) {
      if (Math.hypot(a.x - x, a.z - z) < (a.foot + foot) * clearance) return null;
    }
    anchors.push({ x, z, foot });

    const yaw = o.yaw ?? angle + rng.range(-0.3, 0.3);
    const scale = o.scale ?? 1;
    const cy = heightAt(x, z);
    const c = mesh.center;
    const sy = Math.sin(yaw), cyaw = Math.cos(yaw);
    const p = [
      x + (c[0] * cyaw + c[2] * sy) * scale,
      cy + c[1] * scale,
      z + (-c[0] * sy + c[2] * cyaw) * scale,
    ];
    const prop = {
      kind,
      mesh,
      loose: !!o.loose,
      lift: o.lift ?? 1,
      foot,
      scale,
      boundR: mesh.radius * scale,
      anchor: [x, cy, z],
      p,
      v: [0, 0, 0],
      q: qYaw(quat(), yaw),
      w: [0, 0, 0],
      yaw,
      grounded: true,
      wob: 0,
      phase: rng() * TAU,
    };
    props.push(prop);
    if (mesh.lights) {
      for (const L of mesh.lights) {
        const lx = L.p[0] * scale, ly = L.p[1] * scale, lz = L.p[2] * scale;
        lights.push({
          p: [p[0] + lx * cyaw + lz * sy, p[1] + ly, p[2] - lx * sy + lz * cyaw],
          color: L.color,
          size: L.size,
          alpha: L.alpha,
        });
      }
    }
    return prop;
  };

  const tryPlace = (kind, makeMesh, angle, radii, o = {}) => {
    for (let attempt = 0; attempt < 14; attempt++) {
      const rad = radii[0] + (radii[1] - radii[0]) * rng();
      const ang = angle + rng.range(-0.16, 0.16);
      const clearance = Math.max(0.85, 1.0 - attempt * 0.02);
      const mesh = makeMesh();
      const p = addProp(kind, mesh, ang, rad, o, clearance);
      if (p) return p;
    }
    // Deterministic fallback: take the roomiest slot on the snowfield.
    let best = null;
    for (let i = 0; i < 32; i++) {
      const ang = angle + (i / 32) * TAU;
      for (const rad of [0.1, 0.16, 0.22, 0.28, 0.34, 0.4, 0.46, 0.52, 0.57]) {
        const x = Math.sin(ang) * rad, z = Math.cos(ang) * rad;
        let room = Infinity;
        for (const a of anchors) {
          room = Math.min(room, Math.hypot(a.x - x, a.z - z) - (a.foot + (o.foot ?? 0.09)));
        }
        if (best === null || room > best.room) best = { ang, rad, room };
      }
    }
    if (!best) return null;
    return addProp(kind, makeMesh(), best.ang, best.rad, o, 0);
  };

  // The four large pieces anchor the composition.
  tryPlace('tree', () => buildTree(rng, pal), Math.PI + 0.22, [0.35, 0.41], { foot: 0.09 });
  tryPlace('nativity', () => buildNativity(rng, pal), Math.PI - 0.92, [0.33, 0.39], {
    foot: 0.20, yaw: 0.1 + rng.range(-0.1, 0.1),
  });
  tryPlace('snowman', () => buildSnowman(rng, pal), -0.8, [0.29, 0.35], { foot: 0.14 });
  tryPlace('reindeer', () => buildReindeer(rng, pal), 0.86, [0.29, 0.37], { foot: 0.12 });

  // Villagers: two or three, one with a lantern.
  const peopleAngles = [-0.34, 0.4, 2.25, 1.5];
  const nPeople = rng.int(2, 3);
  for (let i = 0; i < nPeople; i++) {
    const lantern = i === 0;
    tryPlace('person', () => buildPerson(rng, pal, { lantern, bobble: rng.chance(0.4) }),
      peopleAngles[i], [0.26, 0.44], { foot: 0.06 });
  }

  // Gifts, clustered toward the tree and one out front.
  const nGifts = rng.int(3, 5);
  const giftAngles = [Math.PI + 0.55, Math.PI - 0.35, 0.1, 1.35, -1.55];
  for (let i = 0; i < nGifts; i++) {
    tryPlace('gift', () => buildGift(rng, pal, rng.range(0.85, 1.15)),
      giftAngles[i], [0.15, 0.46], { foot: 0.07, loose: true, lift: 1 });
  }

  // Animals.
  tryPlace('rabbit', () => buildRabbit(rng, pal), 0.52, [0.34, 0.52], {
    foot: 0.06, loose: true, lift: 0.9,
  });
  tryPlace('fox', () => buildFox(rng, pal), -1.62, [0.36, 0.54], {
    foot: 0.09, loose: true, lift: 0.8,
  });
  tryPlace('robin', () => buildRobin(rng, pal), 2.5, [0.3, 0.54], {
    foot: 0.045, loose: true, lift: 1.1,
  });

  // Fill any empty gaps with a small extra gift so the snowfield never reads bare.
  if (rng.chance(0.6)) {
    tryPlace('gift', () => buildGift(rng, pal, rng.range(0.8, 1)), 2.9, [0.28, 0.46], {
      foot: 0.065, loose: true, lift: 1,
    });
  }

  return {
    seed,
    pal,
    R: GLASS_RADIUS,
    terrain,
    base,
    glass,
    props,
    lights,
    snowCount: 760 + rng.int(0, 180),
    snowRadius: 0.0075 + rng.range(0, 0.0022),
  };
}
