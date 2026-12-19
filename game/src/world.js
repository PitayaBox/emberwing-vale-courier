// Emberwing Vale world: deterministic terrain, river, lake, village, airfield and the ring course.
// All art and names are original; everything is generated from fixed seeds, no assets, no network.

export const WORLD = {
  name: "Emberwing Vale",
  airfield: { x: 0, z: 0, heading: 0, length: 980, width: 64, elevation: 6 },
  lake: { x: 1900, z: 1500, radius: 820 },
};

// Small deterministic PRNG so every pilot flies the same vale.
export function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hash2(ix, iz) {
  let n = (ix * 374761393 + iz * 668265263) | 0;
  n = (n ^ (n >> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >> 16)) >>> 0) / 4294967296;
}

// Smooth value noise in [0,1].
export function noise2(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

export function riverX(z) {
  return 620 * Math.sin(z / 2100) + 260 * Math.sin(z / 760 + 1.7);
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Terrain height in metres. A flat green valley floor follows the river; forested
// shoulders rise to rocky, snow-capped ridges; a lake basin sits south-east.
export function terrainHeight(x, z) {
  const dRiver = Math.abs(x - riverX(z));
  const valley = smooth(240, 2100, dRiver);
  let h = valley * valley * 620;
  h += valley * 190 * noise2(x / 620, z / 620);
  h += 46 * noise2(x / 340 + 9, z / 340) * (0.25 + valley);
  h += 14 * noise2(x / 110, z / 110);
  // Rolling meadow undulation on the valley floor, kept gentle for landings.
  h += (1 - valley) * 7 * noise2(x / 480 + 31, z / 480);
  // Carve the river channel.
  h -= 16 * Math.exp(-(dRiver * dRiver) / (2 * 95 * 95));
  // Lake basin.
  const dl = Math.hypot(x - WORLD.lake.x, z - WORLD.lake.z);
  h = h * smooth(WORLD.lake.radius * 0.55, WORLD.lake.radius * 1.25, dl) - 10 * (1 - smooth(0, WORLD.lake.radius, dl));
  // Flatten the airfield plateau (runway runs north-south through the origin).
  const da = Math.max(Math.abs(x) - 150, Math.abs(z) - 640);
  const flat = smooth(0, 420, da);
  h = WORLD.airfield.elevation * (1 - flat) + h * flat;
  return h;
}

export function isWater(x, z, h) {
  if (h > 1.5) return false;
  const dl = Math.hypot(x - WORLD.lake.x, z - WORLD.lake.z);
  return dl < WORLD.lake.radius || Math.abs(x - riverX(z)) < 130;
}

// The eight gates of the courier course, flown in order, then home to the runway.
export const RINGS = [
  { x: 60,    y: 150, z: -1150, heading: 0.05,  r: 46, label: "Vale Gate" },
  { x: 520,   y: 210, z: -2050, heading: 0.55,  r: 44, label: "Pine Shoulder" },
  { x: 1350,  y: 300, z: -2450, heading: 1.25,  r: 42, label: "Ember Ridge" },
  { x: 2150,  y: 260, z: -1650, heading: 2.15,  r: 42, label: "Hawk Turn" },
  { x: 2350,  y: 190, z: -350,  heading: 2.85,  r: 40, label: "Lakeward" },
  { x: 1950,  y: 150, z: 950,   heading: 3.45,  r: 40, label: "Mirror Water" },
  { x: 1050,  y: 175, z: 1750,  heading: 4.15,  r: 42, label: "Millbrook" },
  { x: 260,   y: 140, z: 1250,  heading: 5.65,  r: 44, label: "Home Gate" },
];

// Mail-drop targets: villages that want their parcels. Press F overhead.
export const DROP_ZONES = [
  { x: 880, z: -2280, name: "Ridgefoot" },
  { x: 2260, z: 420,  name: "Lakeshore" },
  { x: 640, z: 1620,  name: "Millbrook" },
];

function scatter(count, seed, accept) {
  const rng = makeRng(seed);
  const out = [];
  let guard = count * 30;
  while (out.length < count && guard-- > 0) {
    const x = (rng() - 0.5) * 7600;
    const z = (rng() - 0.5) * 7600;
    const h = terrainHeight(x, z);
    if (accept(x, z, h, rng)) out.push({ x, z, h, s: 0.75 + rng() * 0.9, rot: rng() * Math.PI * 2, tone: rng() });
  }
  return out;
}

const nearRunway = (x, z, pad = 130) => Math.abs(x) < pad && Math.abs(z) < 720;

export const TREES = scatter(1500, 1234567, (x, z, h, rng) =>
  h > 4 && h < 330 && !nearRunway(x, z) && Math.abs(x - riverX(z)) > 150 && rng() < 0.25 + h / 420);

export const ROCKS = scatter(260, 7654321, (x, z, h) => h > 90 && !nearRunway(x, z));

// Village houses clustered around the drop zones and the airfield hamlet.
export const HOUSES = (() => {
  const rng = makeRng(424242);
  const out = [];
  const clusters = [...DROP_ZONES, { x: -420, z: 260, name: "Airfield Hamlet" }, { x: -900, z: -1500, name: "Westbank" }];
  for (const c of clusters) {
    const n = 16 + Math.floor(rng() * 10);
    for (let i = 0; i < n; i++) {
      const x = c.x + (rng() - 0.5) * 520;
      const z = c.z + (rng() - 0.5) * 520;
      if (nearRunway(x, z, 190)) continue;
      const h = terrainHeight(x, z);
      if (h < 3 || h > 240) continue;
      out.push({ x, z, h, s: 0.8 + rng() * 0.7, rot: Math.floor(rng() * 4) * Math.PI / 2 + (rng() - 0.5) * 0.4, tone: rng() });
    }
  }
  return out;
})();

export const WINDMILLS = [
  { x: 760, z: 1480 }, { x: 920, z: 1820 }, { x: -1150, z: -900 },
].map((p) => ({ ...p, h: terrainHeight(p.x, p.z) }));

export const LIGHTHOUSE = { x: 1180, z: 980, h: terrainHeight(1180, 980) };

export const CLOUDS = (() => {
  const rng = makeRng(987654);
  return Array.from({ length: 46 }, () => ({
    x: (rng() - 0.5) * 9000, z: (rng() - 0.5) * 9000,
    y: 520 + rng() * 420, s: 140 + rng() * 320, tone: rng(),
  }));
})();

// Runway geometry helpers shared by rendering, physics and the minimap.
export function onRunway(x, z, margin = 0) {
  return Math.abs(x - WORLD.airfield.x) <= WORLD.airfield.width / 2 + margin &&
         Math.abs(z - WORLD.airfield.z) <= WORLD.airfield.length / 2 + margin;
}
