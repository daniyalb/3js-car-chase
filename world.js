// Procedural world definition: seeded noise, the winding highway and the terrain height/biome functions.

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const F2 = 0.5 * (Math.sqrt(3) - 1);
const G2 = (3 - Math.sqrt(3)) / 6;
const GRAD = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];

// 2D simplex noise in roughly [-1, 1]
export function makeNoise(seed) {
  const rand = mulberry32(seed);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  const perm = new Uint8Array(512);
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];

  return function noise(xin, yin) {
    const s = (xin + yin) * F2;
    const i = Math.floor(xin + s), j = Math.floor(yin + s);
    const t = (i + j) * G2;
    const x0 = xin - (i - t), y0 = yin - (j - t);
    const i1 = x0 > y0 ? 1 : 0, j1 = x0 > y0 ? 0 : 1;
    const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2;
    const x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2;
    const ii = i & 255, jj = j & 255;
    let n = 0;
    let t0 = 0.5 - x0 * x0 - y0 * y0;
    if (t0 > 0) { const g = GRAD[perm[ii + perm[jj]] & 7]; t0 *= t0; n += t0 * t0 * (g[0] * x0 + g[1] * y0); }
    let t1 = 0.5 - x1 * x1 - y1 * y1;
    if (t1 > 0) { const g = GRAD[perm[ii + i1 + perm[jj + j1]] & 7]; t1 *= t1; n += t1 * t1 * (g[0] * x1 + g[1] * y1); }
    let t2 = 0.5 - x2 * x2 - y2 * y2;
    if (t2 > 0) { const g = GRAD[perm[ii + 1 + perm[jj + 1]] & 7]; t2 *= t2; n += t2 * t2 * (g[0] * x2 + g[1] * y2); }
    return 70 * n;
  };
}

function fbm(noise, x, y, octaves) {
  let sum = 0, amp = 1, norm = 0, f = 1;
  for (let o = 0; o < octaves; o++) {
    sum += noise(x * f, y * f) * amp;
    norm += amp; amp *= 0.5; f *= 2;
  }
  return sum / norm;
}

export function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export const ROAD_HALF = 10; // half width of the paved area, in world units
export const WATER_LEVEL = 0;

export function createWorld(seed) {
  const nRoad = makeNoise(seed * 7 + 1);
  const nBiome = makeNoise(seed * 13 + 2);
  const nHill = makeNoise(seed * 17 + 3);
  const nMount = makeNoise(seed * 19 + 4);
  const nDetail = makeNoise(seed * 23 + 5);

  const rawRoad = z => 70 * nRoad(z * 0.0014, 0.5) + 14 * nRoad(z * 0.005, 7.3);
  const road0 = rawRoad(0);
  const roadX = z => rawRoad(z) - road0;
  const roadSlope = z => (roadX(z + 2) - roadX(z - 2)) / 4;
  const roadH = z => 6 + 3.5 * nRoad(z * 0.003, 20.1) + 1.5 * nRoad(z * 0.011, 33.7);
  // Half width measured along x, so the paved area follows the road direction on curves
  const roadHalfAt = z => ROAD_HALF * Math.sqrt(1 + roadSlope(z) ** 2);

  // Biome weights: s = snowy mountains, g = grassland, d = desert
  function weights(x, z, out) {
    const b = fbm(nBiome, x * 0.0009, z * 0.0009, 2);
    const s = 1 - smoothstep(-0.3, -0.1, b);
    const d = smoothstep(0.1, 0.3, b);
    out.s = s; out.d = d; out.g = Math.max(0, 1 - s - d);
    return out;
  }

  const w = { s: 0, g: 0, d: 0 };
  function height(x, z) {
    const dist = Math.abs(x - roadX(z));
    const rh = roadH(z);
    const f = smoothstep(ROAD_HALF * 1.9, 140, dist);
    if (f === 0) return rh;

    weights(x, z, w);
    let h = 0;
    if (w.g > 0) h += w.g * (6 + 16 * fbm(nHill, x * 0.005, z * 0.005, 4));
    if (w.d > 0) {
      const dunes = 8 + 7 * fbm(nHill, x * 0.006 + 50, z * 0.006, 3);
      const mesa = 24 * smoothstep(0.1, 0.22, fbm(nMount, x * 0.0025, z * 0.0025, 2));
      h += w.d * (dunes + mesa);
    }
    if (w.s > 0) {
      const ridge = 1 - Math.abs(fbm(nMount, x * 0.0035, z * 0.0035, 4));
      h += w.s * (10 + 120 * Math.pow(ridge, 2.2));
    }
    return rh + (h - rh) * f;
  }

  const noiseV = (x, z) => nDetail(x, z);
  const forest = (x, z) => fbm(nDetail, x * 0.01 + 100, z * 0.01, 2);

  function biomeName(x, z) {
    weights(x, z, w);
    return w.s > w.g && w.s > w.d ? 'Snowy mountains' : w.d > w.g ? 'Desert' : 'Grassland';
  }

  return { seed, roadX, roadSlope, roadH, roadHalfAt, weights, height, noiseV, forest, biomeName };
}
