// Deterministic pseudo-randomness. Every generated detail in the globe is a
// pure function of the seed string, so a seed fully describes a scene.

export function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// mulberry32
export function makeRng(seed) {
  let a = seed >>> 0;
  const rng = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  rng.range = (lo, hi) => lo + rng() * (hi - lo);
  rng.int = (lo, hi) => Math.floor(lo + rng() * (hi - lo + 1));
  rng.pick = (arr) => arr[Math.floor(rng() * arr.length)];
  rng.chance = (p) => rng() < p;
  rng.sign = () => (rng() < 0.5 ? -1 : 1);
  rng.fork = () => makeRng(hashSeed(String(rng())));
  rng.seed = a;
  return rng;
}

export function randomSeed() {
  const words = [
    'frost', 'hazel', 'juniper', 'maple', 'cedar', 'ember', 'ivory',
    'linden', 'mistle', 'north', 'pewter', 'quiet', 'rowan', 'sable',
  ];
  const w1 = words[Math.floor(Math.random() * words.length)];
  const w2 = words[Math.floor(Math.random() * words.length)];
  const n = Math.floor(Math.random() * 9000 + 1000);
  return `${w1}-${w2}-${n}`;
}

export function seedLabel(seed) {
  return seed.replace(/[^a-z0-9-]/gi, '').slice(0, 34);
}
