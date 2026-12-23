// Seeded scene assembly: pick the palette, build the snowfield, then arrange
// the props in a ring around the front of the globe without overlapping.

import { hashSeed, makeRng } from './rng.js';
import { quat, qYaw, TAU } from './mathx.js';
import {
  makePalette, buildTree, buildSnowman, buildNativity, buildReindeer,
  buildChurch, buildCottage, buildCardinal, buildDove,
  buildGift, buildPerson, buildRabbit, buildFox, buildRobin,
  buildTrinket, TRINKET_KINDS,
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

  // The cast is rolled, not fixed. One to three hero pieces anchor the
  // composition, so a globe can be nothing but a tree, nothing but a snowman,
  // or a full village with a nativity and a reindeer. The church and the
  // cottage turn a globe into a place; the birds are small hero pieces that
  // can carry a scene on their own.
  const heroes = [
    {
      kind: 'tree', weight: 3.4, angle: Math.PI + 0.22, radii: [0.35, 0.41],
      foot: 0.09, build: () => buildTree(rng, pal),
    },
    {
      kind: 'snowman', weight: 3.2, angle: -0.8, radii: [0.29, 0.35],
      foot: 0.14, build: () => buildSnowman(rng, pal),
    },
    {
      kind: 'church', weight: 2.8, angle: Math.PI + 0.78, radii: [0.25, 0.33],
      foot: 0.24, build: () => buildChurch(rng, pal),
      yaw: () => rng.range(-0.35, 0.35),
    },
    {
      kind: 'cottage', weight: 2.2, angle: 2.6, radii: [0.28, 0.36],
      foot: 0.17, build: () => buildCottage(rng, pal),
      yaw: () => rng.range(-0.4, 0.4),
    },
    {
      kind: 'nativity', weight: 1.9, angle: Math.PI - 0.92, radii: [0.33, 0.39],
      foot: 0.20, build: () => buildNativity(rng, pal),
      yaw: () => 0.1 + rng.range(-0.1, 0.1),
    },
    {
      kind: 'cardinal', weight: 1.8, angle: 0.34, radii: [0.2, 0.34],
      foot: 0.10, scale: 1.1, build: () => buildCardinal(rng, pal),
      yaw: () => rng.range(-0.5, 0.5),
    },
    {
      kind: 'dove', weight: 1.7, angle: -0.3, radii: [0.18, 0.32],
      foot: 0.12, scale: 1.2, build: () => buildDove(rng, pal),
      yaw: () => rng.range(-0.5, 0.5),
    },
    {
      kind: 'reindeer', weight: 1.7, angle: 0.86, radii: [0.29, 0.37],
      foot: 0.12, build: () => buildReindeer(rng, pal),
    },
  ];

  const bag = [];
  for (const h of heroes) for (let i = 0; i < Math.round(h.weight * 10); i++) bag.push(h);
  const wantHeroes = rng.pick([1, 1, 1, 2, 2, 3]);
  const chosen = [];
  while (chosen.length < wantHeroes && bag.length) {
    const h = bag.splice(rng.int(0, bag.length - 1), 1)[0];
    if (!chosen.includes(h)) chosen.push(h);
  }
  for (const h of chosen) {
    const o = { foot: h.foot };
    if (h.yaw) o.yaw = h.yaw();
    if (h.scale) o.scale = h.scale;
    tryPlace(h.kind, h.build, h.angle, h.radii, o);
  }

  // Villagers: sometimes a crowd, sometimes nobody at all.
  const peopleAngles = [-0.34, 0.4, 2.25, 1.5];
  const nPeople = rng.pick([0, 1, 2, 2, 3]);
  for (let i = 0; i < nPeople; i++) {
    const lantern = i === 0;
    tryPlace('person', () => buildPerson(rng, pal, { lantern, bobble: rng.chance(0.4) }),
      peopleAngles[i], [0.26, 0.44], { foot: 0.06 });
  }

  // Gifts: none at all is a real option.
  const giftAngles = [Math.PI + 0.55, Math.PI - 0.35, 0.1, 1.35, -1.55];
  const nGifts = rng.pick([0, 1, 2, 3, 4, 5]);
  for (let i = 0; i < nGifts; i++) {
    tryPlace('gift', () => buildGift(rng, pal, rng.range(0.85, 1.15)),
      giftAngles[i], [0.15, 0.46], { foot: 0.07, loose: true, lift: 1 });
  }

  // Animals: any subset of the three.
  const animals = [
    { kind: 'rabbit', angle: 0.52, radii: [0.34, 0.52], foot: 0.06, lift: 0.9, build: () => buildRabbit(rng, pal) },
    { kind: 'fox', angle: -1.62, radii: [0.36, 0.54], foot: 0.09, lift: 0.8, build: () => buildFox(rng, pal) },
    { kind: 'robin', angle: 2.5, radii: [0.3, 0.54], foot: 0.045, lift: 1.1, build: () => buildRobin(rng, pal) },
  ];
  const nAnimals = rng.pick([0, 1, 1, 2, 2, 3]);
  const order = [0, 1, 2];
  for (let i = order.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [order[i], order[j]] = [order[j], order[i]];
  }
  for (let i = 0; i < nAnimals; i++) {
    const a = animals[order[i]];
    tryPlace(a.kind, a.build, a.angle, a.radii, { foot: a.foot, loose: true, lift: a.lift });
  }

  // Trinkets: small loose pieces that swirl through the scene when shaken.
  const nTrinkets = rng.int(4, 7);
  for (let i = 0; i < nTrinkets; i++) {
    const kind = TRINKET_KINDS[rng.int(0, TRINKET_KINDS.length - 1)];
    const a = (i / nTrinkets) * TAU + rng.range(-0.45, 0.45);
    tryPlace(kind, () => buildTrinket(rng, pal, kind), a, [0.14, 0.6], {
      foot: 0.035, loose: true, lift: 1.5,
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
    snowCount: 2500 + rng.int(0, 800),
    snowRadius: 0.0075 + rng.range(0, 0.0022),
  };
}
