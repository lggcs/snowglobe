// Procedural props. Every builder puts the object's base at y = 0 and faces +z,
// so placement in the globe is a yaw plus a point on the snow.

import { MeshBuilder, rgb, shade, mixc } from './mesh.js';
import { TAU, lerp, clamp } from './mathx.js';

export function makePalette(rng) {
  // One era, one material story: walnut, brass, cranberry, forest, navy, cream.
  const ornaments = [rgb('#8f1d24'), rgb('#c9a227'), rgb('#e8e0cc'), rgb('#26406b'), rgb('#3f6a4a')];
  return {
    snow: rgb('#eef3fb'),
    snowDeep: rgb('#c7d6e8'),
    ice: rgb('#a9cfe0'),
    pine: [rgb('#1d4a37'), rgb('#235a41'), rgb('#173d2e'), rgb('#2a6349')],
    wood: [rgb('#6d4a30'), rgb('#543723'), rgb('#7f5a3a'), rgb('#3f2919')],
    woodDark: rgb('#402a1a'),
    straw: rgb('#b99a55'),
    gold: rgb('#d8ad4f'),
    brass: rgb('#a9853f'),
    cranberry: rgb('#8f1d24'),
    red: rgb('#b3262c'),
    navy: rgb('#223a5e'),
    blue: rgb('#33557f'),
    cream: rgb('#efe8d8'),
    skin: rgb('#d9a982'),
    coal: rgb('#141519'),
    carrot: rgb('#cf6a1f'),
    deer: rgb('#7a5634'),
    deerLight: rgb('#c8b08a'),
    fox: rgb('#a34f24'),
    foxLight: rgb('#efe6d6'),
    bird: rgb('#6b4a2e'),
    birdBreast: rgb('#b23a2a'),
    cardinal: rgb('#bf2f22'),
    cardinalDeep: rgb('#8a1b14'),
    dove: rgb('#f4efe2'),
    slate: rgb('#33414f'),
    giftWrap: [rgb('#8f1d24'), rgb('#26406b'), rgb('#3f6a4a'), rgb('#d8ad4f')],
    ribbon: rgb('#e3d3a8'),
    ornaments,
    rng,
  };
}

// Snow that settles on a shape: a shallow dome, and a drift banked round a
// prop's foot so the prop reads as standing in the snow rather than on a plane.
function dust(b, x, y, z, rx, ry, rz, pal) {
  b.ellipsoid(x, y, z, rx, ry, rz, 9, 6, mixc(pal.snow, pal.snowDeep, 0.16));
}

function drift(b, x, z, rx, rz, pal) {
  b.ellipsoid(x, 0.009, z, rx, 0.011, rz, 12, 6, mixc(pal.snow, pal.snowDeep, 0.22));
}

export function buildTree(rng, pal) {
  const b = new MeshBuilder({ rand: rng, dust: 0.4, jitter: 0.06 });
  b.cylinder(0, 0, 0, 0.038, 0.026, 0.14, 8, pal.wood[1]);
  drift(b, 0, 0, 0.145, 0.145, pal);
  const tiers = 4;
  const tops = [];
  for (let i = 0; i < tiers; i++) {
    const y0 = 0.075 + i * 0.115;
    const h = 0.235 - i * 0.012;
    const r = 0.165 - i * 0.034 + rng.range(-0.008, 0.008);
    const green = pal.pine[i % pal.pine.length];
    b.cone(0, y0, 0, r, h, 16, green);
    // snow resting on the upper third of every tier
    b.cone(0, y0 + h * 0.52, 0, r * 0.66, h * 0.5, 14, mixc(pal.snow, pal.snowDeep, 0.25));
    tops.push({ y0, h, r });
  }
  // garland / baubles on the tier surfaces
  const nOrn = rng.int(7, 10);
  for (let k = 0; k < nOrn; k++) {
    const tier = tops[rng.int(0, tops.length - 2)];
    const f = rng.range(0.15, 0.6);
    const a = rng() * TAU;
    const rr = tier.r * (1 - f) * 1.02;
    const y = tier.y0 + f * tier.h;
    const c = pal.ornaments[rng.int(0, pal.ornaments.length - 1)];
    b.ellipsoid(Math.cos(a) * rr, y, Math.sin(a) * rr, 0.014, 0.014, 0.014, 5, 7, c);
  }
  // star
  const topY = tops[tops.length - 1].y0 + tops[tops.length - 1].h + 0.02;
  b.octa(0, topY + 0.03, 0, 0.026, 0.046, 0.026, rgb('#f4d886'));
  b.cylinder(0, topY - 0.06, 0, 0.012, 0.012, 0.08, 6, pal.wood[1]);
  const mesh = b.build();
  mesh.material.spec = 0.3;
  mesh.lights = [{ p: [0, topY + 0.03, 0], color: rgb('#ffd98a'), size: 0.085, alpha: 0.5 }];
  return mesh;
}

export function buildSnowman(rng, pal) {
  const b = new MeshBuilder({ rand: rng, dust: 0.25, jitter: 0.04 });
  const snow = mixc(pal.snow, rgb('#dfe9f7'), 0.25);
  drift(b, 0, 0, 0.155, 0.155, pal);
  b.ellipsoid(0, 0.13, 0, 0.135, 0.128, 0.135, 14, 20, snow);
  b.ellipsoid(0, 0.325, 0, 0.097, 0.093, 0.097, 12, 18, snow);
  b.ellipsoid(0, 0.462, 0, 0.073, 0.071, 0.073, 12, 18, snow);
  // face, front is +z
  b.ellipsoid(-0.027, 0.487, 0.061, 0.011, 0.012, 0.008, 5, 6, pal.coal);
  b.ellipsoid(0.027, 0.487, 0.061, 0.011, 0.012, 0.008, 5, 6, pal.coal);
  b.push().translate(0, 0.458, 0.062).rotateX(Math.PI / 2);
  b.cone(0, 0, 0, 0.014, 0.075, 8, pal.carrot);
  b.pop();
  for (let i = 0; i < 3; i++) {
    b.ellipsoid(0, 0.29 + i * 0.036, 0.089 + i * 0.002, 0.009, 0.009, 0.006, 4, 6, pal.coal);
  }
  // twig arms
  for (const s of [-1, 1]) {
    b.push().translate(s * 0.085, 0.35, 0).rotateZ(s * 0.95);
    b.box(0, 0.07, 0, 0.013, 0.16, 0.013, rgb('#3a2a1c'));
    b.pop();
    b.push().translate(s * 0.085, 0.35, 0).rotateZ(s * 0.95).translate(0, 0.14, 0).rotateZ(s * -0.7);
    b.box(0, 0.035, 0, 0.01, 0.08, 0.01, rgb('#3a2a1c'));
    b.pop();
  }
  // scarf + tail
  b.cylinder(0, 0.395, 0, 0.077, 0.075, 0.028, 14, pal.red);
  b.push().translate(0.03, 0.36, 0.07).rotateZ(0.25).rotateX(0.15);
  b.box(0, 0, 0, 0.038, 0.09, 0.014, pal.red);
  b.pop();
  // top hat
  b.cylinder(0, 0.523, 0, 0.083, 0.083, 0.011, 16, pal.coal);
  b.cylinder(0, 0.532, 0, 0.051, 0.049, 0.072, 14, pal.coal);
  b.cylinder(0, 0.545, 0, 0.052, 0.051, 0.013, 14, pal.red);
  const mesh = b.build();
  mesh.material.spec = 0.18;
  return mesh;
}

export function buildNativity(rng, pal) {
  const b = new MeshBuilder({ rand: rng, dust: 0.22, jitter: 0.05 });
  const wood = pal.wood[0], woodD = pal.wood[3], woodL = pal.wood[2];
  b.box(0, 0.016, 0, 0.40, 0.032, 0.26, woodL);
  b.box(0, 0.115, -0.114, 0.40, 0.20, 0.022, woodD);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.box(sx * 0.184, 0.115, sz * 0.114, 0.026, 0.23, 0.026, wood);
  }
  // gabled roof
  for (const s of [-1, 1]) {
    b.push().translate(0, 0.205, s * 0.058).rotateX(-s * 0.62);
    b.box(0, 0, 0, 0.44, 0.02, 0.17, woodD);
    b.pop();
    b.push().translate(0, 0.247, s * 0.052).rotateX(-s * 0.62);
    b.box(0, 0, 0, 0.455, 0.016, 0.05, mixc(pal.snow, pal.snowDeep, 0.3));
    b.pop();
  }
  // straw bed and manger
  b.box(0, 0.035, 0.03, 0.30, 0.022, 0.17, pal.straw);
  b.box(0, 0.062, 0.062, 0.105, 0.028, 0.065, woodL);
  b.box(0, 0.079, 0.062, 0.092, 0.012, 0.055, mixc(pal.straw, pal.cream, 0.35));
  b.ellipsoid(0, 0.089, 0.062, 0.026, 0.015, 0.016, 6, 8, pal.cream);
  b.ellipsoid(0, 0.098, 0.072, 0.012, 0.012, 0.012, 5, 7, pal.skin);
  // Mary
  b.cone(-0.118, 0.02, 0.05, 0.038, 0.10, 10, pal.blue);
  b.cone(-0.118, 0.108, 0.05, 0.032, 0.055, 9, pal.navy);
  b.ellipsoid(-0.118, 0.108, 0.066, 0.015, 0.015, 0.012, 5, 7, pal.skin);
  // Joseph
  b.cone(0.118, 0.02, 0.045, 0.037, 0.112, 10, pal.wood[1]);
  b.ellipsoid(0.118, 0.122, 0.052, 0.017, 0.017, 0.015, 5, 7, pal.skin);
  b.cylinder(0.118, 0.133, 0.05, 0.019, 0.019, 0.022, 8, pal.wood[2]);
  b.push().translate(0.152, 0.005, 0.03).rotateZ(-0.06);
  b.cylinder(0, 0, 0, 0.0045, 0.0045, 0.18, 5, rgb('#8a6a42'));
  b.pop();
  // star
  b.octa(0, 0.30, 0.03, 0.026, 0.043, 0.012, rgb('#f6dc8f'));
  // a sheep by the manger
  b.ellipsoid(0.135, 0.038, -0.062, 0.032, 0.024, 0.025, 7, 9, pal.cream);
  b.ellipsoid(0.16, 0.05, -0.045, 0.016, 0.015, 0.016, 5, 7, pal.cream);
  for (const sz of [-1, 1]) {
    b.box(0.135, 0.014, -0.062 + sz * 0.014, 0.008, 0.024, 0.008, pal.coal);
  }
  const mesh = b.build();
  mesh.material.spec = 0.2;
  mesh.lights = [{ p: [0, 0.30, 0.03], color: rgb('#ffdd93'), size: 0.075, alpha: 0.42 }];
  return mesh;
}

export function buildReindeer(rng, pal) {
  const b = new MeshBuilder({ rand: rng, dust: 0.3, jitter: 0.06 });
  b.ellipsoid(0, 0.155, -0.012, 0.10, 0.062, 0.058, 10, 14, pal.deer);
  b.ellipsoid(0, 0.128, 0.01, 0.082, 0.035, 0.045, 8, 12, pal.deerLight);
  drift(b, 0, 0, 0.105, 0.07, pal);
  dust(b, 0, 0.214, -0.014, 0.066, 0.011, 0.044, pal);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.box(sx * 0.058, 0.055, sz * 0.042, 0.019, 0.11, 0.019, pal.deer);
    b.box(sx * 0.058, 0.008, sz * 0.046, 0.022, 0.018, 0.026, pal.coal);
  }
  b.push().translate(0, 0.215, 0.028).rotateX(-0.42);
  b.box(0, 0, 0, 0.048, 0.11, 0.052, pal.deer);
  b.pop();
  b.box(0, 0.296, 0.074, 0.052, 0.052, 0.072, pal.deer);
  b.box(0, 0.282, 0.116, 0.036, 0.036, 0.034, pal.deerLight);
  b.ellipsoid(0, 0.286, 0.136, 0.015, 0.014, 0.012, 5, 7, rgb('#d8342a'));
  for (const s of [-1, 1]) {
    b.push().translate(s * 0.034, 0.318, 0.055).rotateZ(-s * 0.3);
    b.box(0, 0.012, 0, 0.014, 0.034, 0.02, pal.deer);
    b.pop();
    // antlers
    b.push().translate(s * 0.026, 0.322, 0.052).rotateZ(s * 0.45).rotateX(-0.25);
    b.box(0, 0.045, 0, 0.009, 0.10, 0.009, rgb('#8d7550'));
    b.box(0, 0.085, 0.018, 0.007, 0.05, 0.007, rgb('#8d7550'));
    b.push().translate(0, 0.06, 0).rotateZ(s * -0.5);
    b.box(0, 0.022, 0, 0.007, 0.05, 0.007, rgb('#8d7550'));
    b.pop();
    b.push().translate(0, 0.095, 0.02).rotateZ(s * -0.3);
    b.box(0, 0.018, 0, 0.006, 0.04, 0.006, rgb('#8d7550'));
    b.pop();
    b.pop();
  }
  b.push().translate(0, 0.175, -0.07).rotateX(0.5);
  b.box(0, 0, 0, 0.018, 0.05, 0.018, pal.deerLight);
  b.pop();
  const mesh = b.build();
  mesh.material.spec = 0.22;
  mesh.lights = [{ p: [0, 0.286, 0.146], color: rgb('#ff6a4d'), size: 0.06, alpha: 0.5 }];
  return mesh;
}

// A village church: stone nave under a slate gable, a square tower with a lit
// round window over an arched door, and a short spire carrying a gold cross.
export function buildChurch(rng, pal) {
  const b = new MeshBuilder({ rand: rng, dust: 0.3, jitter: 0.05 });
  const stone = mixc(pal.cream, pal.ice, 0.34);
  const stoneD = shade(stone, 0.82);
  const slate = pal.slate;
  const snowCap = mixc(pal.snow, pal.snowDeep, 0.26);
  const glow = rgb('#ffd489');
  const timber = pal.wood[3];

  const zBack = -0.21, zFront = 0.15;
  const midZ = (zBack + zFront) / 2;

  // plinth and nave
  b.box(0, 0.014, midZ, 0.335, 0.028, 0.40, stoneD);
  b.box(0, 0.115, midZ, 0.30, 0.19, 0.36, stone);

  // gable roof: two slate slabs meeting over the nave, each under a snow slab
  const ridgeY = 0.303, eaveY = 0.208, halfW = 0.176;
  const ang = Math.atan2(ridgeY - eaveY, halfW);
  const slope = Math.hypot(halfW, ridgeY - eaveY);
  for (const s of [-1, 1]) {
    b.push().translate((s * halfW) / 2, (ridgeY + eaveY) / 2, midZ).rotateZ(-s * ang);
    b.box(0, 0, 0, slope + 0.014, 0.018, 0.392, slate);
    b.pop();
    b.push().translate((s * halfW) / 2, (ridgeY + eaveY) / 2 + 0.017, midZ).rotateZ(-s * ang);
    b.box(0, 0, 0, slope * 0.84, 0.014, 0.372, snowCap);
    b.pop();
  }
  // gable ends, filling the triangle under the roof (nudged off the wall plane
  // so the two faces do not fight for the same depth)
  for (const z of [zBack, zFront]) {
    const gz = z + (z === zFront ? 0.0015 : -0.0015);
    b.tri([-0.15, 0.205, gz], [0.15, 0.205, gz], [0, 0.298, gz], stone);
  }

  // tower, buttresses and cornice
  const tz = 0.225;
  b.box(0, 0.235, tz, 0.155, 0.43, 0.15, stone);
  for (const s of [-1, 1]) b.box(s * 0.086, 0.15, tz, 0.024, 0.26, 0.15, stoneD);
  b.box(0, 0.452, tz, 0.178, 0.016, 0.172, stoneD);

  // arched door with a strip of lamplight under it
  b.box(0, 0.056, 0.3025, 0.074, 0.092, 0.012, timber);
  b.push().translate(0, 0.102, 0.3085).rotateX(Math.PI / 2);
  b.disc(0, 0, 0, 0.037, 12, timber);
  b.pop();
  b.box(0, 0.0125, 0.3055, 0.058, 0.006, 0.004, glow);
  // round window over the door
  b.push().translate(0, 0.20, 0.3085).rotateX(Math.PI / 2);
  b.disc(0, 0, 0, 0.030, 12, glow);
  b.pop();
  // belfry openings
  for (const s of [-1, 1]) b.box(s * 0.032, 0.355, 0.3065, 0.030, 0.072, 0.010, pal.coal);
  for (const s of [-1, 1]) b.box(s * 0.0835, 0.355, tz, 0.010, 0.072, 0.044, pal.coal);

  // spire: a four-sided pyramid turned so its faces look down the axes
  b.push().translate(0, 0.458, tz).rotateY(Math.PI / 4);
  b.cone(0, 0, 0, 0.116, 0.132, 4, slate);
  b.cone(0, 0.078, 0, 0.038, 0.046, 4, snowCap);
  b.pop();
  // cross
  b.box(0, 0.607, tz, 0.008, 0.052, 0.008, pal.gold);
  b.box(0, 0.619, tz, 0.030, 0.008, 0.008, pal.gold);

  // nave windows, lit from inside
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 2; i++) {
      const z = -0.12 + i * 0.18;
      b.box(sx * 0.1515, 0.124, z, 0.007, 0.092, 0.036, timber);
      b.box(sx * 0.154, 0.124, z, 0.004, 0.070, 0.024, glow);
    }
  }

  drift(b, 0, 0.005, 0.205, 0.255, pal);
  b.ellipsoid(0, 0.024, 0.262, 0.088, 0.013, 0.05, 10, 6, mixc(pal.snow, pal.snowDeep, 0.2));

  const mesh = b.build();
  mesh.material.spec = 0.2;
  mesh.lights = [
    { p: [0, 0.20, 0.35], color: rgb('#ffd489'), size: 0.08, alpha: 0.5 },
    { p: [0.17, 0.124, 0.06], color: rgb('#ffcf86'), size: 0.06, alpha: 0.34 },
  ];
  return mesh;
}

// A timber-framed cottage: plastered walls, a snow-load roof, a smoking
// chimney, two lit windows and a wreath on the door.
export function buildCottage(rng, pal) {
  const b = new MeshBuilder({ rand: rng, dust: 0.32, jitter: 0.05 });
  const plaster = mixc(pal.cream, pal.wood[0], 0.2);
  const beam = pal.woodDark;
  const roofC = mixc(pal.wood[1], pal.coal, 0.22);
  const snowCap = mixc(pal.snow, pal.snowDeep, 0.28);
  const glow = rgb('#ffd489');
  const brick = mixc(pal.red, pal.wood[1], 0.45);

  const W = 0.245, D = 0.215, y0 = 0.018, H = 0.215;
  const top = y0 + H;
  b.box(0, 0.018, 0, W + 0.022, 0.032, D + 0.022, shade(plaster, 0.7));
  b.box(0, y0 + H / 2, 0, W, H, D, plaster);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.box(sx * (W / 2 - 0.005), y0 + H / 2, sz * (D / 2 - 0.005), 0.016, H, 0.016, beam);
  }
  b.box(0, top - 0.011, 0, W + 0.006, 0.015, D + 0.006, beam);

  // gable roof, ridge running along x so the gable faces the front
  const ridgeY = 0.345, eaveY = 0.228, halfD = 0.134;
  const ang = Math.atan2(ridgeY - eaveY, halfD);
  const slope = Math.hypot(halfD, ridgeY - eaveY);
  for (const s of [-1, 1]) {
    b.push().translate(0, (ridgeY + eaveY) / 2, (s * halfD) / 2).rotateX(s * ang);
    b.box(0, 0, 0, W + 0.05, 0.018, slope + 0.016, roofC);
    b.pop();
    b.push().translate(0, (ridgeY + eaveY) / 2 + 0.017, (s * halfD) / 2).rotateX(s * ang);
    b.box(0, 0, 0, W + 0.036, 0.014, slope * 0.84, snowCap);
    b.pop();
  }
  for (const sx of [-1, 1]) {
    const gx = sx * (W / 2 + 0.0015);
    b.tri([gx, top - 0.006, -D / 2], [gx, top - 0.006, D / 2],
      [gx, ridgeY - 0.012, 0], plaster);
  }

  // chimney
  b.box(-0.058, 0.30, -0.048, 0.044, 0.15, 0.044, brick);
  b.box(-0.058, 0.372, -0.048, 0.052, 0.014, 0.052, shade(brick, 0.82));
  b.ellipsoid(-0.058, 0.381, -0.048, 0.027, 0.008, 0.027, 8, 7, snowCap);

  // door, wreath and two lit windows
  b.box(0, 0.068, 0.1095, 0.060, 0.106, 0.012, pal.wood[2]);
  b.box(0, 0.068, 0.1165, 0.042, 0.084, 0.005, shade(pal.wood[3], 1.05));
  b.ellipsoid(0, 0.086, 0.1195, 0.018, 0.018, 0.006, 7, 8, pal.pine[1]);
  b.box(0, 0.011, 0.1165, 0.052, 0.008, 0.004, rgb('#ffcf86'));
  for (const s of [-1, 1]) {
    b.box(s * 0.078, 0.148, 0.1095, 0.046, 0.05, 0.010, beam);
    b.box(s * 0.078, 0.148, 0.1145, 0.034, 0.038, 0.004, glow);
    b.box(s * 0.104, 0.148, 0.1085, 0.014, 0.052, 0.008, shade(pal.pine[2], 1.12));
  }

  drift(b, 0, 0.008, 0.168, 0.155, pal);

  const mesh = b.build();
  mesh.material.spec = 0.18;
  mesh.lights = [
    { p: [0, 0.148, 0.14], color: rgb('#ffd489'), size: 0.065, alpha: 0.42 },
    { p: [-0.078, 0.148, 0.14], color: rgb('#ffcf86'), size: 0.05, alpha: 0.3 },
  ];
  return mesh;
}

// A cardinal on a snow-laden twig, with a cluster of berries.
export function buildCardinal(rng, pal) {
  const b = new MeshBuilder({ rand: rng, dust: 0.12, jitter: 0.05 });
  const bark = pal.wood[1];
  const red = pal.cardinal, deep = pal.cardinalDeep;
  drift(b, 0, 0, 0.078, 0.078, pal);

  // forked twig: an upright stem and a branch across it
  b.push().translate(-0.012, 0, 0.004).rotateZ(0.1);
  b.cylinder(0, 0, 0, 0.015, 0.0105, 0.158, 7, bark);
  b.pop();
  b.push().translate(0, 0.155, 0.004).rotateZ(Math.PI / 2).translate(0, -0.058, 0);
  b.cylinder(0, 0, 0, 0.0095, 0.008, 0.116, 6, bark);
  b.pop();
  dust(b, 0, 0.162, 0.004, 0.05, 0.007, 0.011, pal);
  dust(b, -0.02, 0.150, 0.004, 0.014, 0.008, 0.013, pal);

  // berries hanging under the branch tip
  for (const [dx, dy, dz] of [[0.034, -0.014, 0.010], [0.044, -0.020, 0.001], [0.026, -0.023, 0.005]]) {
    b.cylinder(dx, 0.156 + dy, 0.004 + dz, 0.0018, 0.0018, 0.012, 4, bark);
    b.ellipsoid(dx, 0.132 + dy, 0.004 + dz, 0.0072, 0.0072, 0.0072, 4, 6, pal.red);
  }

  // body, breast, head and crest
  b.ellipsoid(0, 0.212, -0.004, 0.043, 0.047, 0.055, 9, 12, red);
  b.ellipsoid(0, 0.201, 0.022, 0.034, 0.037, 0.036, 8, 10, shade(red, 1.12));
  b.ellipsoid(0, 0.263, 0.033, 0.031, 0.030, 0.031, 7, 9, red);
  b.push().translate(0, 0.282, 0.020).rotateX(-0.45);
  b.cone(0, 0, 0, 0.017, 0.040, 6, red);
  b.pop();
  // black mask, orange beak
  b.ellipsoid(0, 0.260, 0.052, 0.021, 0.017, 0.012, 5, 7, pal.coal);
  b.push().translate(0, 0.258, 0.060).rotateX(Math.PI / 2);
  b.cone(0, 0, 0, 0.013, 0.030, 6, pal.carrot);
  b.pop();

  // folded wings and a tail sweeping down behind
  for (const s of [-1, 1]) {
    b.ellipsoid(s * 0.033, 0.215, -0.010, 0.013, 0.027, 0.038, 6, 8, deep);
  }
  b.push().translate(0, 0.198, -0.056).rotateX(0.5);
  b.box(0, -0.020, 0, 0.026, 0.008, 0.078, deep);
  b.pop();
  // feet gripping the twig
  for (const s of [-1, 1]) {
    b.box(s * 0.013, 0.172, 0.010, 0.007, 0.020, 0.007, pal.coal);
    b.box(s * 0.013, 0.165, 0.020, 0.007, 0.005, 0.014, pal.coal);
  }

  const mesh = b.build();
  mesh.material.spec = 0.2;
  return mesh;
}

// A white dove perched on a snow-capped stone, an olive sprig in its beak.
export function buildDove(rng, pal) {
  const b = new MeshBuilder({ rand: rng, dust: 0.14, jitter: 0.04 });
  const white = pal.dove;
  const soft = mixc(pal.dove, pal.snowDeep, 0.28);
  const stone = mixc(pal.ice, pal.snowDeep, 0.35);
  const beak = mixc(pal.coal, pal.wood[1], 0.4);
  drift(b, 0, 0, 0.088, 0.088, pal);

  // weathered stone with a cap of snow
  b.cylinder(0, 0.004, 0, 0.062, 0.048, 0.052, 9, stone);
  b.ellipsoid(0.012, 0.030, 0.030, 0.022, 0.014, 0.016, 7, 6, shade(stone, 1.08));
  b.ellipsoid(0, 0.055, 0, 0.052, 0.010, 0.052, 10, 8, mixc(pal.snow, pal.snowDeep, 0.18));

  // body, breast, head
  b.ellipsoid(0, 0.115, -0.006, 0.040, 0.044, 0.056, 9, 12, white);
  b.ellipsoid(0, 0.108, 0.020, 0.032, 0.034, 0.034, 8, 10, shade(white, 1.04));
  b.ellipsoid(0, 0.168, 0.032, 0.027, 0.027, 0.028, 7, 9, white);
  for (const s of [-1, 1]) b.ellipsoid(s * 0.015, 0.172, 0.048, 0.004, 0.004, 0.003, 4, 5, pal.coal);
  b.push().translate(0, 0.164, 0.056).rotateX(Math.PI / 2);
  b.cone(0, 0, 0, 0.008, 0.021, 6, beak);
  b.pop();

  // folded wings with a couple of feather lines
  for (const s of [-1, 1]) {
    b.ellipsoid(s * 0.031, 0.118, -0.012, 0.012, 0.028, 0.040, 6, 8, soft);
    for (let i = 0; i < 2; i++) {
      b.box(s * 0.041, 0.122 - i * 0.016, -0.008 - i * 0.004, 0.003, 0.006, 0.030,
        mixc(soft, pal.ice, 0.45));
    }
  }
  // tail fan
  for (const i of [-1, 0, 1]) {
    b.push().translate(i * 0.010, 0.104, -0.052).rotateX(0.62).rotateY(i * 0.22);
    b.box(0, 0, 0, 0.013, 0.006, 0.072, i === 0 ? white : soft);
    b.pop();
  }

  // olive sprig carried in the beak
  b.push().translate(0, 0.166, 0.070).rotateX(0.42).rotateZ(0.2);
  b.cylinder(0, 0, 0, 0.0028, 0.0024, 0.055, 4, pal.pine[0]);
  for (const s of [-1, 1]) {
    b.push().translate(0, 0.030, 0).rotateZ(s * 0.9);
    b.ellipsoid(0, 0.014, 0, 0.006, 0.013, 0.003, 5, 6, pal.pine[1]);
    b.pop();
    b.push().translate(0, 0.046, 0).rotateZ(s * 1.1);
    b.ellipsoid(0, 0.011, 0, 0.005, 0.010, 0.003, 5, 6, pal.pine[2]);
    b.pop();
  }
  b.pop();

  const mesh = b.build();
  mesh.material.spec = 0.16;
  return mesh;
}

export function buildGift(rng, pal, scale = 1) {
  const b = new MeshBuilder({ rand: rng, dust: 0.12, jitter: 0.05 });
  const w = rng.range(0.085, 0.14) * scale;
  const h = rng.range(0.07, 0.115) * scale;
  const d = rng.range(0.085, 0.13) * scale;
  const wrap = pal.giftWrap[rng.int(0, pal.giftWrap.length - 1)];
  b.box(0, h / 2, 0, w, h, d, wrap);
  const rib = pal.ribbon;
  b.box(0, h / 2, 0, w * 1.015, h * 1.015, 0.012 * scale, rib);
  b.box(0, h / 2, 0, 0.012 * scale, h * 1.015, d * 1.015, rib);
  // bow
  for (const s of [-1, 1]) {
    b.push().translate(s * 0.018 * scale, h + 0.006 * scale, 0).rotateZ(s * 0.7);
    b.box(0, 0.014 * scale, 0, 0.008 * scale, 0.03 * scale, 0.024 * scale, rib);
    b.pop();
  }
  b.ellipsoid(0, h + 0.012 * scale, 0, 0.011 * scale, 0.011 * scale, 0.014 * scale, 4, 6, rib);
  drift(b, 0, 0, w * 0.60, d * 0.60, pal);
  dust(b, 0, h * 0.985, 0, w * 0.38, 0.008 * scale, d * 0.38, pal);
  const mesh = b.build();
  mesh.material.spec = 0.16;
  return mesh;
}

export function buildPerson(rng, pal, opts = {}) {
  const b = new MeshBuilder({ rand: rng, dust: 0.18, jitter: 0.05 });
  const coat = opts.coat || rng.pick([pal.cranberry, pal.navy, pal.pine[1], pal.wood[1]]);
  const h = rng.range(0.215, 0.25) * (opts.child ? 0.78 : 1);
  const s = h / 0.235;
  // boots and legs
  for (const sg of [-1, 1]) {
    b.box(sg * 0.015 * s, 0.012 * s, 0.008 * s, 0.026 * s, 0.024 * s, 0.042 * s, pal.coal);
    b.box(sg * 0.015 * s, 0.048 * s, 0, 0.023 * s, 0.06 * s, 0.024 * s, shade(coat, 0.65));
  }
  drift(b, 0, 0.012 * s, 0.052 * s, 0.05 * s, pal);
  b.cylinder(0, 0.072 * s, 0, 0.043 * s, 0.033 * s, 0.10 * s, 12, coat);
  b.cylinder(0, 0.168 * s, 0, 0.033 * s, 0.03 * s, 0.014 * s, 12, shade(coat, 0.85));
  dust(b, 0, 0.170 * s, 0, 0.034 * s, 0.006 * s, 0.03 * s, pal);
  for (const sg of [-1, 1]) {
    b.push().translate(sg * 0.042 * s, 0.155 * s, 0).rotateZ(sg * 0.22);
    b.box(0, -0.04 * s, 0, 0.019 * s, 0.085 * s, 0.022 * s, coat);
    b.pop();
    b.ellipsoid(sg * 0.052 * s, 0.105 * s, 0.004 * s, 0.012 * s, 0.012 * s, 0.012 * s, 4, 6, pal.skin);
  }
  b.cylinder(0, 0.172 * s, 0, 0.033 * s, 0.032 * s, 0.013 * s, 12, rng.pick([pal.cream, pal.red, pal.gold]));
  b.ellipsoid(0, 0.196 * s, 0, 0.027 * s, 0.028 * s, 0.026 * s, 8, 10, pal.skin);
  if (opts.bobble || rng.chance(0.5)) {
    b.cylinder(0, 0.208 * s, 0, 0.029 * s, 0.027 * s, 0.03 * s, 10, rng.pick(pal.ornaments));
    b.ellipsoid(0, 0.243 * s, 0, 0.014 * s, 0.014 * s, 0.014 * s, 5, 7, pal.cream);
  } else {
    b.cylinder(0, 0.212 * s, 0, 0.037 * s, 0.037 * s, 0.007 * s, 12, pal.coal);
    b.cylinder(0, 0.216 * s, 0, 0.026 * s, 0.025 * s, 0.038 * s, 12, pal.coal);
    b.cylinder(0, 0.221 * s, 0, 0.027 * s, 0.027 * s, 0.009 * s, 12, pal.red);
  }
  if (opts.lantern) {
    b.push().translate(0.058 * s, 0.085 * s, 0.02 * s);
    b.box(0, 0, 0, 0.024 * s, 0.03 * s, 0.02 * s, pal.brass);
    b.box(0, 0, 0.011 * s, 0.014 * s, 0.018 * s, 0.004 * s, rgb('#ffd08a'));
    b.pop();
  }
  const mesh = b.build();
  mesh.material.spec = 0.18;
  if (opts.lantern) {
    mesh.lights = [{ p: [0.058 * s, 0.085 * s, 0.032 * s], color: rgb('#ffcf86'), size: 0.055, alpha: 0.55 }];
  }
  return mesh;
}

export function buildRabbit(rng, pal) {
  const b = new MeshBuilder({ rand: rng, dust: 0.15, jitter: 0.04 });
  const fur = mixc(pal.cream, pal.ice, 0.2);
  drift(b, 0, -0.004, 0.058, 0.068, pal);
  b.ellipsoid(0, 0.038, -0.008, 0.042, 0.037, 0.052, 9, 12, fur);
  dust(b, 0, 0.070, -0.012, 0.030, 0.008, 0.036, pal);
  b.ellipsoid(0, 0.069, 0.042, 0.026, 0.025, 0.024, 7, 9, fur);
  for (const s of [-1, 1]) {
    b.push().translate(s * 0.012, 0.086, 0.04).rotateZ(s * 0.18).rotateX(-0.1);
    b.box(0, 0.028, 0, 0.011, 0.055, 0.014, fur);
    b.pop();
    b.ellipsoid(s * 0.018, 0.075, 0.06, 0.006, 0.006, 0.004, 4, 5, pal.coal);
    b.box(s * 0.018, 0.008, 0.026, 0.016, 0.016, 0.032, rgb('#fdfbf4'));
  }
  b.ellipsoid(0, 0.04, -0.06, 0.016, 0.016, 0.016, 5, 7, rgb('#fdfbf4'));
  b.ellipsoid(0, 0.064, 0.063, 0.006, 0.005, 0.004, 4, 5, rgb('#c97b7b'));
  const mesh = b.build();
  mesh.material.spec = 0.12;
  return mesh;
}

export function buildFox(rng, pal) {
  const b = new MeshBuilder({ rand: rng, dust: 0.22, jitter: 0.05 });
  drift(b, 0, -0.004, 0.06, 0.075, pal);
  b.ellipsoid(0, 0.058, -0.006, 0.033, 0.038, 0.062, 9, 12, pal.fox);
  dust(b, 0, 0.088, -0.012, 0.026, 0.008, 0.044, pal);
  b.ellipsoid(0, 0.05, 0.024, 0.026, 0.03, 0.036, 7, 9, pal.foxLight);
  b.box(0, 0.092, 0.07, 0.042, 0.036, 0.042, pal.fox);
  b.cone(0, 0.083, 0.086, 0.019, 0.04, 8, pal.foxLight);
  for (const s of [-1, 1]) {
    b.cone(s * 0.017, 0.108, 0.062, 0.011, 0.03, 6, pal.fox);
    b.ellipsoid(s * 0.016, 0.099, 0.088, 0.005, 0.005, 0.004, 4, 5, pal.coal);
    b.box(s * 0.016, 0.028, 0.032, 0.009, 0.055, 0.011, pal.fox);
    b.box(s * 0.016, 0.028, -0.036, 0.009, 0.055, 0.011, pal.fox);
  }
  b.push().translate(0, 0.07, -0.082).rotateX(-0.5);
  b.ellipsoid(0, 0.02, -0.012, 0.024, 0.042, 0.024, 7, 9, pal.fox);
  b.ellipsoid(0, 0.05, -0.022, 0.016, 0.016, 0.016, 5, 7, pal.foxLight);
  b.pop();
  const mesh = b.build();
  mesh.material.spec = 0.16;
  return mesh;
}

export function buildRobin(rng, pal) {
  const b = new MeshBuilder({ rand: rng, dust: 0.1, jitter: 0.04 });
  drift(b, 0, -0.002, 0.038, 0.038, pal);
  b.ellipsoid(0, 0.042, 0, 0.03, 0.034, 0.032, 8, 10, pal.bird);
  dust(b, 0, 0.062, -0.012, 0.019, 0.006, 0.022, pal);
  b.ellipsoid(0, 0.036, 0.014, 0.023, 0.026, 0.02, 7, 9, pal.birdBreast);
  b.ellipsoid(0, 0.075, 0.006, 0.021, 0.021, 0.02, 6, 8, pal.bird);
  b.push().translate(0, 0.073, 0.024).rotateX(Math.PI / 2);
  b.cone(0, 0, 0, 0.007, 0.02, 5, rgb('#d9a23a'));
  b.pop();
  b.push().translate(0, 0.05, -0.03).rotateX(-0.5);
  b.box(0, 0, 0, 0.026, 0.008, 0.038, shade(pal.bird, 0.8));
  b.pop();
  for (const s of [-1, 1]) {
    b.box(s * 0.012, 0.008, 0, 0.005, 0.018, 0.005, rgb('#3a2a1c'));
    b.ellipsoid(s * 0.013, 0.082, 0.02, 0.004, 0.004, 0.003, 3, 4, pal.coal);
  }
  const mesh = b.build();
  mesh.material.spec = 0.14;
  return mesh;
}

// Small loose pieces: the things that swirl around the figures when the globe
// is shaken. Base at y = 0 like every other prop.
export const TRINKET_KINDS = ['bauble', 'bell', 'candy', 'cone', 'star'];

export function buildTrinket(rng, pal, kind) {
  const b = new MeshBuilder({ rand: rng, dust: 0.12, jitter: 0.06 });
  const s = rng.range(0.85, 1.2);
  const gold = pal.gold, brass = pal.brass;

  if (kind === 'bauble') {
    const c = pal.ornaments[rng.int(0, pal.ornaments.length - 1)];
    b.ellipsoid(0, 0.030 * s, 0, 0.030 * s, 0.031 * s, 0.030 * s, 10, 12, c);
    b.cylinder(0, 0.062 * s, 0, 0.009 * s, 0.009 * s, 0.011 * s, 8, brass);
    b.ellipsoid(0, 0.069 * s, 0, 0.007 * s, 0.008 * s, 0.007 * s, 5, 6, gold);
    dust(b, 0, 0.041 * s, 0, 0.026 * s, 0.007 * s, 0.026 * s, pal);
  } else if (kind === 'bell') {
    b.cone(0, 0.004 * s, 0, 0.031 * s, 0.046 * s, 12, brass);
    b.cylinder(0, 0.050 * s, 0, 0.010 * s, 0.009 * s, 0.009 * s, 8, shade(brass, 1.1));
    b.ellipsoid(0, 0.009 * s, 0, 0.009 * s, 0.009 * s, 0.009 * s, 6, 7, shade(brass, 0.65));
    dust(b, 0, 0.049 * s, 0, 0.019 * s, 0.006 * s, 0.019 * s, pal);
  } else if (kind === 'candy') {
    b.cylinder(0, 0, 0, 0.0075 * s, 0.0075 * s, 0.080 * s, 8, pal.red);
    for (let i = 0; i < 3; i++) {
      b.cylinder(0, (0.014 + i * 0.026) * s, 0, 0.0082 * s, 0.0082 * s, 0.007 * s, 8, pal.cream);
    }
    b.push().translate(0, 0.080 * s, 0).rotateZ(0.9);
    b.cylinder(0, 0, 0, 0.0075 * s, 0.0075 * s, 0.022 * s, 8, pal.red);
    b.pop();
  } else if (kind === 'cone') {
    b.ellipsoid(0, 0.022 * s, 0, 0.015 * s, 0.022 * s, 0.015 * s, 8, 8, pal.wood[1]);
    for (let i = 0; i < 3; i++) {
      b.cone(0, (0.006 + i * 0.012) * s, 0, (0.020 - i * 0.005) * s, 0.015 * s, 9,
        shade(pal.wood[2], 0.85 + i * 0.1));
    }
    dust(b, 0, 0.040 * s, 0, 0.011 * s, 0.005 * s, 0.011 * s, pal);
  } else {
    b.cylinder(0, 0.005 * s, 0, 0.006 * s, 0.006 * s, 0.010 * s, 6, brass);
    b.octa(0, 0.032 * s, 0, 0.026 * s, 0.030 * s, 0.009 * s, rgb('#f3d98c'));
  }
  const mesh = b.build();
  mesh.material.spec = 0.45;
  mesh.material.gloss = 36;
  return mesh;
}

// --- static environment ----------------------------------------------------

export const TERRAIN_RADIUS = 0.745;

export function buildTerrain(rng, pal, glassRadius = 1) {
  const R = TERRAIN_RADIUS;
  const hills = [];
  const nh = rng.int(2, 3);
  for (let i = 0; i < nh; i++) {
    const a = rng() * TAU;
    const rr = rng.range(0.06, 0.34);
    hills.push({
      x: Math.cos(a) * rr,
      z: Math.sin(a) * rr,
      h: rng.range(0.02, 0.042),
      s: rng.range(0.12, 0.2),
    });
  }
  const ph1 = rng() * TAU, ph2 = rng() * TAU;
  const ph3 = rng() * TAU, ph4 = rng() * TAU;
  const heightAt = (x, z) => {
    const r = Math.hypot(x, z);
    let y = -0.618;
    y += 0.014 * Math.cos(x * 5.4 + ph1) * Math.cos(z * 4.6 + ph2);
    for (const h of hills) {
      const dx = x - h.x, dz = z - h.z;
      y += h.h * Math.exp(-(dx * dx + dz * dz) / (2 * h.s * h.s));
    }
    // A deep drift is heaped against the glass: the field climbs out from the
    // middle of the floor and stands proud of the collar's lip, so the rim
    // reads as filled snow instead of a wooden trough. The last few
    // centimetres tuck away under the collar, out of sight.
    const rise = Math.min(1, Math.max(0, (r - 0.4) / 0.295));
    const bank = rise * rise * (3 - 2 * rise);
    const tuck = Math.min(1, Math.max(0, (r - 0.695) / 0.05));
    const a = Math.atan2(z, x);
    y += bank * (0.088
      + 0.008 * Math.cos(3 * a + ph3)
      + 0.005 * Math.cos(5 * a + ph4));
    y -= 0.17 * tuck * tuck;
    return y;
  };

  const b = new MeshBuilder({ rand: rng, dust: 0.0, jitter: 0.03 });
  const rings = 18, seg = 46;
  const grid = [];
  for (let i = 0; i <= rings; i++) {
    const rr = R * Math.pow(i / rings, 0.9);
    const row = [];
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * TAU;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      row.push([x, heightAt(x, z), z]);
    }
    grid.push(row);
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < seg; j++) {
      const j2 = (j + 1) % seg;
      const a = grid[i][j], bb = grid[i][j2], c = grid[i + 1][j2], d = grid[i + 1][j];
      const col = mixc(pal.snow, pal.snowDeep, 0.1 + 0.18 * rng());
      if (i !== 0) b.tri(a, bb, d, col);
      b.tri(bb, c, d, col);
    }
  }

  // drifts against the glass, and a patch of pond ice
  const mounds = [];
  const nm = rng.int(2, 3);
  for (let i = 0; i < nm; i++) {
    const a = Math.PI + rng.range(-0.9, 0.9);
    const rr = rng.range(0.5, 0.6);
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    const y = heightAt(x, z);
    b.ellipsoid(x, y + 0.005, z, rng.range(0.07, 0.12), rng.range(0.03, 0.05), rng.range(0.06, 0.1), 7, 10, mixc(pal.snow, pal.snowDeep, 0.22));
    mounds.push([x, z]);
  }
  const pa = rng.range(-0.5, 0.5) + Math.PI;
  const pr = rng.range(0.24, 0.4);
  const px = Math.cos(pa) * pr, pz = Math.sin(pa) * pr;
  const py = heightAt(px, pz);
  b.disc(px, py + 0.004, pz, 0.085, 18, mixc(pal.ice, pal.snow, 0.25));
  b.disc(px, py + 0.006, pz, 0.07, 18, mixc(pal.ice, pal.cream, 0.2));

  // saplings along the back rim
  const ns = rng.int(2, 4);
  for (let i = 0; i < ns; i++) {
    const a = Math.PI + rng.range(-1.1, 1.1);
    const rr = rng.range(0.56, 0.66);
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    const y = heightAt(x, z);
    const hh = rng.range(0.07, 0.13);
    b.cone(x, y, z, hh * 0.42, hh, 8, pal.pine[rng.int(0, 3)]);
    b.cone(x, y + hh * 0.1, z, hh * 0.45, hh * 0.36, 8, mixc(pal.snow, pal.snowDeep, 0.2));
  }

  const mesh = b.build();
  mesh.material.spec = 0.1;
  mesh.material.gloss = 10;
  return { mesh, heightAt, radius: R, mounds };
}

export function buildBase(rng, pal) {
  const b = new MeshBuilder({ rand: rng, dust: 0, jitter: 0.03 });
  const dark = pal.woodDark;
  const mid = pal.wood[0];
  // Collar the glass sits in. A ring, not a disc: the snowfield runs through
  // the opening and meets the glass at the seam, so no wood shows inside.
  b.cylinder(0, -0.735, 0, 0.83, 0.795, 0.085, 44, dark, false);
  b.cylinder(0, -0.66, 0, 0.695, 0.695, 0.075, 44, dark, false);
  b.ring(0, -0.650, 0, 0.695, 0.795, 44, mid);
  b.cylinder(0, -0.742, 0, 0.842, 0.838, 0.026, 44, pal.gold, false);
  b.ring(0, -0.742, 0, 0.83, 0.842, 44, pal.gold);
  // tapered body
  b.cylinder(0, -0.90, 0, 0.70, 0.788, 0.165, 44, mid);
  b.cylinder(0, -0.912, 0, 0.706, 0.706, 0.014, 44, pal.brass);
  // foot
  b.cylinder(0, -0.955, 0, 0.73, 0.712, 0.043, 44, dark);
  b.disc(0, -0.955, 0, 0.73, 44, shade(dark, 0.75));
  // plaque
  b.box(0, -0.842, 0.742, 0.30, 0.092, 0.022, pal.brass);
  b.box(0, -0.842, 0.754, 0.268, 0.062, 0.004, shade(pal.brass, 1.15));
  for (let i = -1; i <= 1; i++) {
    b.box(0, -0.842 + i * 0.017, 0.757, 0.19, 0.005, 0.003, shade(pal.brass, 0.6));
  }
  const mesh = b.build();
  mesh.material.spec = 0.55;
  mesh.material.gloss = 42;
  return mesh;
}

export function buildGlass(glassRadius = 1) {
  const b = new MeshBuilder({ rand: () => 0.5, dust: 0, jitter: 0 });
  b.ellipsoid(0, 0, 0, glassRadius, glassRadius, glassRadius, 24, 40, [1, 1, 1]);
  return b.build();
}
