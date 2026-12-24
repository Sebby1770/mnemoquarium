/* The garden: what grows on the floor, from the eelgrass by the Hull to the
 * things in the Forgetting that keep their own light.
 *
 * The deep used to be empty for a dull reason. Its worms and polyps were
 * scattered once over the whole fifty-five square kilometres, so you could
 * play for an evening and never pass one. Everything here is streamed instead,
 * in small cells around the boat, seeded by cell — so there is always a garden
 * under you, and it is the same garden when you come back.
 *
 * Every plant carries three things in its vertices: how much light a point
 * gives off, how far it leans in the current, and how it hides. The shader
 * does the rest on the GPU, so the whole field costs a dozen draw calls and
 * nothing per plant per frame. It answers four things: the boat passing (it
 * leans, and flares), a sonar front crossing it (it rings), your floodlights
 * (the shy kinds shut), and the dark (it reads brighter once you cut them).
 *
 * The light also lands somewhere. Each cell's plants are splatted into a small
 * texture that glowfloor.js lays over the seabed, which is why a lantern
 * stands in a pool of its own colour instead of floating over black mud. */

import * as THREE from "three";

import { SEA } from "./config.js";
import { effectsTier } from "./quality.js";
import { mergeParts, part, ribbon } from "./sprig.js";
import { tube } from "./geo.js";
import {
  TAU, clamp, clamp01, fbm2D, lerp, makeRng, randInt, randRange, smoothstep,
} from "./util.js";

export const GARDEN = {
  cell: 28,          // metres; small, so a cell is one frame's worth of work
  reach: 4.5,        // cells either side of the boat
  map: 128,          // texels across the light laid on the seabed
  span: 256,         // metres that texture covers
  stirs: 8,          // disturbances remembered at once
  keepOff: 30,       // nothing tall grows this close to the Hull
};

const STATION_TALL = 4;          // metres: "tall", near the Hull
const PING_SPEED = 150;          // the same front water.js paints on the floor
const STIR_EVERY = 0.4;
const HUNTER_EVERY = 0.6;
const HUNTER_REACH = 70;
const TIER_EVERY = 1.5;
/* Plants per cell by effects tier. The plants in a cell are in seeded order,
   so a slower machine sees the same garden with some of it missing rather
   than a different one. */
const SHARE = [0.36, 0.68, 1];

/* Light, by band. Blue-green carries furthest through water and is what most
   of the real deep has settled on; the violet is the Forgetting's own idea. */
const LIGHTS = [
  { depth: 0, hues: [0x9affd8, 0xffe3a0, 0x8fe9ff] },
  { depth: 180, hues: [0x7dffb8, 0xb6ff9a, 0x59f0d2] },
  { depth: 420, hues: [0x36c8ff, 0x5affe2, 0x7fa8ff] },
  { depth: 780, hues: [0x2fc0ff, 0x4dffc8, 0xa08cff] },
  { depth: 1220, hues: [0xb79aff, 0xdff0ff, 0xff9fdc] },
];

/* depth: [first seen, full from, full to, gone by], metres.
   per:   plants in a full cell. size: metres tall.
   cling: the steepest ground it holds, as the upward part of the normal.
   temper: above zero it flares when disturbed; below, it shuts.
   light: how bright. pool: how much of that light reaches the ground. */
export const GARDEN_KINDS = {
  grass: {
    name: "eelgrass", depth: [5, 13, 90, 145], per: [16, 34], size: [0.7, 2.1],
    clump: 3.4, shapes: 2, light: 0, pool: 0, temper: 0, rate: 0.5, lean: 0.1, cling: 0.72,
  },
  anemone: {
    name: "anemone", depth: [7, 15, 175, 260], per: [3, 8], size: [0.5, 1.5],
    clump: 5, shapes: 2, light: 0.55, pool: 0.12, temper: -0.9, rate: 0.7, lean: 0.12, cling: 0.45,
  },
  cap: {
    name: "lamp cap", depth: [105, 190, 640, 830], per: [4, 10], size: [0.5, 1.9],
    clump: 4, shapes: 2, light: 1.5, pool: 0.55, temper: 0.5, rate: 0.55, lean: 0.12, cling: 0.4,
  },
  pen: {
    name: "sea pen", depth: [115, 200, 560, 720], per: [3, 8], size: [1.5, 4.2],
    clump: 8, shapes: 2, light: 1.7, pool: 0.4, temper: 1, rate: 0.8, lean: 0.14, cling: 0.6,
  },
  fern: {
    name: "whip fern", depth: [140, 230, 1280, 1520], per: [8, 18], size: [0.8, 2.8],
    clump: 4.5, shapes: 2, light: 1.5, pool: 0.35, temper: 0.8, rate: 0.7, lean: 0.12, cling: 0.32,
  },
  glass: {
    name: "glass sponge", depth: [220, 320, 780, 960], per: [1, 4], size: [1.2, 3.8],
    clump: 6, shapes: 2, light: 1.5, pool: 0.5, temper: 0.3, rate: 0.35, lean: 0.08, cling: 0.36,
  },
  lantern: {
    name: "lantern stalk", depth: [210, 320, 1320, 1580], per: [2, 6], size: [2.4, 7.4],
    clump: 9, shapes: 3, light: 3.4, pool: 1, temper: 0.7, rate: 0.6, lean: 0.07, cling: 0.5,
  },
  veil: {
    name: "bead veil", depth: [290, 420, 1380, 1620], per: [0, 2], size: [11, 30],
    clump: 0, shapes: 2, light: 2.6, pool: 0.3, temper: 1, rate: 0.9, lean: 0.03, cling: 0.6,
  },
  worm: {
    name: "tube worms", depth: [440, 580, 1520, 1720], per: [1, 4], size: [1.0, 2.7],
    clump: 5, shapes: 2, light: 1.3, pool: 0.3, temper: -1, rate: 0.5, lean: 0.06, cling: 0.38,
  },
  spire: {
    name: "memory spire", depth: [890, 1040, 1720, 1900], per: [1, 5], size: [2.6, 15],
    clump: 10, shapes: 3, light: 1.15, pool: 0.75, temper: 0.4, rate: 0.28, lean: 0.12, cling: 0.5,
  },
  spark: {
    name: "spark moss", depth: [125, 250, 1720, 1900], per: [12, 26], size: [0.7, 2.0],
    clump: 6, shapes: 2, light: 1.7, pool: 0.4, temper: 0.9, rate: 1.1, lean: 0.1, cling: 0.26,
  },
};

const KIND_IDS = Object.keys(GARDEN_KINDS);

/* How willing a kind is to grow at a depth: a trapezoid, 0 to 1. Pure, so the
   promise that no band is bare can be tested. */
export function suits(kind, depth) {
  const [a, b, c, d] = kind.depth;
  if (depth <= a || depth >= d) return 0;
  if (depth < b) return (depth - a) / (b - a);
  if (depth > c) return (d - depth) / (d - c);
  return 1;
}

/* How overgrown a spot is, 0 to 1. Meadows and bare silt, not a lawn: a floor
   that is equally full everywhere is only wallpaper with leaves. */
export function lushness(seed, x, z) {
  const wide = fbm2D((seed + 4177) >>> 0, x * 0.0125, z * 0.0125, 2);
  return smoothstep(-0.42, 0.34, wide);
}

/* The light a plant grown at this depth gives off, as a hex colour. */
export function lightAt(depth, rng) {
  let i = 0;
  while (i < LIGHTS.length - 1 && depth > LIGHTS[i + 1].depth) i += 1;
  const next = Math.min(LIGHTS.length - 1, i + 1);
  const span = Math.max(1, LIGHTS[next].depth - LIGHTS[i].depth);
  // Bands bleed into each other by the plant, not by the shade.
  const row = rng.random() < clamp01((depth - LIGHTS[i].depth) / span) ? LIGHTS[next] : LIGHTS[i];
  // The first hue is the band's own; the others are the neighbours it allows.
  const roll = rng.random();
  return row.hues[roll < 0.58 ? 0 : roll < 0.86 ? 1 : 2];
}

/* ------------------------------------------------------------ scratch space */

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _colour = new THREE.Color();
const _fwd = new THREE.Vector3();
const _up = new THREE.Vector3();
const _turn = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);

const byHeight = (x, y) => clamp01(y);

/* ---------------------------------------------------------------- the plants
   All built one unit tall with the root at the origin, and scaled in place. */

function buildGrass(rng) {
  const parts = [];
  const blades = 9 + rng.randrange(4);
  for (let i = 0; i < blades; i += 1) {
    const a = rng.random() * TAU;
    const r = Math.sqrt(rng.random()) * 0.16;
    const out = randRange(rng, 0.04, 0.26);
    const h = randRange(rng, 0.52, 1);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const pts = [];
    for (let k = 0; k <= 4; k += 1) {
      const t = k / 4;
      pts.push(new THREE.Vector3(x + Math.cos(a) * out * t * t, h * t - 0.03, z + Math.sin(a) * out * t * t));
    }
    const dry = rng.random();
    parts.push(part(ribbon(pts, 0.032, 0.006, a + Math.PI / 2 + randRange(rng, -0.5, 0.5)), {
      low: 0x1b4a33, high: dry > 0.8 ? 0xb9b65a : 0x7fbf62, bend: byHeight,
    }));
  }
  return mergeParts(parts);
}

const ANEMONE_SKINS = [
  [0x7a2f4a, 0xffa3b8], [0x5a4a1c, 0xffd98a], [0x3a2f6e, 0xc3a8ff], [0x1f5a4a, 0x9dffd6],
];

function buildAnemone(rng, index) {
  const [low, high] = ANEMONE_SKINS[(index * 2 + rng.randrange(2)) % ANEMONE_SKINS.length];
  const parts = [];
  const foot = new THREE.CylinderGeometry(0.17, 0.2, 0.32, 10, 1, true);
  foot.translate(0, 0.13, 0);
  parts.push(part(foot, { low, high: low }));
  const arms = 15;
  for (let i = 0; i < arms; i += 1) {
    const ring = i % 2;
    const a = (i / arms) * TAU + rng.random() * 0.2;
    const lay = ring ? 0.46 : 0.24;
    const h = randRange(rng, 0.55, 0.72) + (ring ? 0 : 0.2);
    const r0 = ring ? 0.15 : 0.08;
    const pts = [
      new THREE.Vector3(Math.cos(a) * r0, 0.26, Math.sin(a) * r0),
      new THREE.Vector3(Math.cos(a) * (r0 + lay * 0.45), 0.26 + h * 0.4, Math.sin(a) * (r0 + lay * 0.45)),
      new THREE.Vector3(Math.cos(a) * (r0 + lay), 0.26 + h * 0.74, Math.sin(a) * (r0 + lay)),
    ];
    parts.push(part(tube(pts, { radius: 0.03, taper: 0.42, segments: 4, radial: 3 }), {
      low, high, glow: (x, y) => smoothstep(0.5, 0.95, y) * 0.8, bend: byHeight,
      shy: (x, y) => smoothstep(0.24, 0.8, y),
    }));
  }
  return mergeParts(parts);
}

function buildCap(rng) {
  const parts = [];
  const caps = 3 + rng.randrange(3);
  for (let i = 0; i < caps; i += 1) {
    const h = i === 0 ? 0.92 : randRange(rng, 0.3, 0.72);
    const r = h * randRange(rng, 0.3, 0.42);
    const a = rng.random() * TAU;
    const d = i === 0 ? 0 : randRange(rng, 0.16, 0.42);
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    const stem = new THREE.CylinderGeometry(r * 0.12, r * 0.2, h, 5, 2, true);
    stem.translate(x, h / 2 - 0.03, z);
    parts.push(part(stem, { low: 0x1c2f35, high: 0x5b7f86, glow: (px, y) => smoothstep(h * 0.4, h, y) * 0.22, bend: (px, y) => y * 0.55 }));
    const dome = new THREE.SphereGeometry(r, 11, 4, 0, TAU, 0, Math.PI / 2);
    dome.scale(1, 0.62, 1);
    dome.translate(x, h, z);
    const phase = rng.random() * 9;
    parts.push(part(dome, {
      low: 0x21434c, high: 0x7fb7b4, bend: h * 0.55,
      // Freckled on top, lit along the rim.
      glow: (px, y, pz) => (y < h + r * 0.06 ? 0.75 : Math.sin(px * 61 + phase) * Math.cos(pz * 57 - phase) > 0.42 ? 0.55 : 0.06),
    }));
    const gills = new THREE.CircleGeometry(r * 0.97, 11);
    gills.rotateX(Math.PI / 2);
    gills.translate(x, h + 0.004, z);
    parts.push(part(gills, { low: 0x9fe6dc, glow: 1, bend: h * 0.55 }));
  }
  return mergeParts(parts);
}

function buildPen(rng) {
  const parts = [];
  const a = rng.random() * TAU;
  const lean = randRange(rng, 0.05, 0.2);
  const spine = [0, 0.3, 0.65, 1].map((t) => new THREE.Vector3(Math.cos(a) * lean * t * t, t - 0.03, Math.sin(a) * lean * t * t));
  parts.push(part(tube(spine, { radius: 0.03, taper: 0.3, segments: 7, radial: 4 }), {
    low: 0x24313a, high: 0x6c8f96, glow: 0.12, bend: byHeight,
  }));
  const curve = new THREE.CatmullRomCurve3(spine);
  const face = rng.random() * Math.PI;
  const verts = [];
  const mask = [];
  const pairs = 13;
  for (let i = 0; i < pairs; i += 1) {
    const t = 0.24 + (i / pairs) * 0.76;
    const at = curve.getPointAt(Math.min(1, t));
    const wide = Math.sin(Math.PI * clamp01(0.14 + (t - 0.24) * 1.08)) * 0.25;
    for (const side of [-1, 1]) {
      const dx = Math.cos(face) * side;
      const dz = Math.sin(face) * side;
      verts.push(at.x, at.y - 0.012, at.z, at.x, at.y + 0.03, at.z);
      verts.push(at.x + dx * wide, at.y + 0.11, at.z + dz * wide);
      mask.push(0.06, 0.06, 1);
    }
  }
  const leaves = new THREE.BufferGeometry();
  leaves.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  leaves.computeVertexNormals();
  parts.push(part(leaves, { low: 0x3b2f52, high: 0xb29ad0, glow: mask, bend: byHeight }));
  return mergeParts(parts);
}

function buildFern(rng) {
  const parts = [];
  const whips = 7 + rng.randrange(3);
  for (let i = 0; i < whips; i += 1) {
    const a = (i / whips) * TAU + rng.random() * 0.6;
    const h = randRange(rng, 0.55, 1);
    const out = randRange(rng, 0.1, 0.42);
    const pts = [0, 0.4, 0.75, 1].map((t) => new THREE.Vector3(
      Math.cos(a) * (0.03 + out * t * t),
      h * (t - 0.1 * t * t * t) - 0.03,
      Math.sin(a) * (0.03 + out * t * t),
    ));
    parts.push(part(tube(pts, { radius: 0.016, taper: 0.4, segments: 5, radial: 3 }), {
      low: 0x15302e, high: 0x4d8a80, glow: (x, y) => smoothstep(h * 0.35, h * 0.95, y) * 0.5, bend: byHeight,
    }));
    const bead = new THREE.OctahedronGeometry(randRange(rng, 0.02, 0.034));
    const tip = pts[pts.length - 1];
    bead.translate(tip.x, tip.y, tip.z);
    parts.push(part(bead, { low: 0xe6fff6, glow: 1, bend: clamp01(tip.y) }));
  }
  return mergeParts(parts);
}

function buildGlass(rng) {
  const parts = [];
  const vases = 1 + rng.randrange(3);
  for (let i = 0; i < vases; i += 1) {
    const h = i === 0 ? 1 : randRange(rng, 0.42, 0.72);
    const w = randRange(rng, 0.15, 0.22) * h;
    const a = rng.random() * TAU;
    const d = i === 0 ? 0 : randRange(rng, 0.16, 0.34);
    const profile = [[0.28, 0], [0.55, 0.12], [0.95, 0.38], [1.08, 0.66], [0.9, 0.9], [1.12, 1]]
      .map(([r, y]) => new THREE.Vector2(r * w, y * h));
    const vase = new THREE.LatheGeometry(profile, 12);
    vase.translate(Math.cos(a) * d, -0.03, Math.sin(a) * d);
    const cx = Math.cos(a) * d;
    const cz = Math.sin(a) * d;
    parts.push(part(vase, {
      low: 0x2a4650, high: 0xb8d6d8, bend: (x, y) => y * 0.25,
      // A lit lip, and ribs up the side: the lattice the real ones are made of.
      glow: (x, y, z) => (y > h * 0.93 ? 1 : Math.cos(Math.atan2(z - cz, x - cx) * 6) > 0 ? 0.3 : 0.05),
    }));
  }
  return mergeParts(parts);
}

function buildLantern(rng) {
  const parts = [];
  const a = rng.random() * TAU;
  const ax = Math.cos(a);
  const az = Math.sin(a);
  const lean = randRange(rng, 0.08, 0.26);
  const spine = [
    [0, -0.04], [lean * 0.12, 0.34], [lean * 0.5, 0.72], [lean, 0.95], [lean + 0.1, 0.985], [lean + 0.165, 0.9],
  ].map(([d, y]) => new THREE.Vector3(ax * d, y, az * d));
  parts.push(part(tube(spine, { radius: 0.019, taper: 0.36, segments: 13, radial: 4 }), {
    low: 0x14222a, high: 0x3f6470, glow: (x, y) => smoothstep(0.15, 1, y) * 0.2, bend: byHeight,
  }));
  const tip = spine[spine.length - 1];
  const bulb = new THREE.SphereGeometry(0.062, 10, 7);
  bulb.scale(1, 1.4, 1);
  bulb.translate(tip.x, tip.y - 0.082, tip.z);
  parts.push(part(bulb, { low: 0xe9fbff, glow: 1, bend: tip.y }));
  const hood = new THREE.ConeGeometry(0.052, 0.06, 7, 1, true);
  hood.translate(tip.x, tip.y - 0.004, tip.z);
  parts.push(part(hood, { low: 0x1c2f38, high: 0x35525c, bend: tip.y }));
  const curve = new THREE.CatmullRomCurve3(spine);
  const buds = 3 + rng.randrange(4);
  for (let i = 0; i < buds; i += 1) {
    const at = curve.getPointAt(randRange(rng, 0.2, 0.72));
    const r = randRange(rng, 0.011, 0.024);
    const b = rng.random() * TAU;
    const bud = new THREE.OctahedronGeometry(r);
    bud.translate(at.x + Math.cos(b) * (0.014 + r), at.y, at.z + Math.sin(b) * (0.014 + r));
    parts.push(part(bud, { low: 0xd6f6ff, glow: 0.7, bend: at.y }));
  }
  return mergeParts(parts);
}

function buildVeil(rng) {
  const parts = [];
  const strands = 3 + rng.randrange(2);
  for (let i = 0; i < strands; i += 1) {
    const a = rng.random() * TAU;
    const d = i === 0 ? 0 : randRange(rng, 0.02, 0.09);
    const h = i === 0 ? 1 : randRange(rng, 0.45, 0.92);
    const bow = randRange(rng, -0.05, 0.05);
    const pts = [0, 0.33, 0.66, 1].map((t) => new THREE.Vector3(
      Math.cos(a) * d + Math.sin(t * 4 + i) * bow, h * t - 0.004, Math.sin(a) * d + Math.cos(t * 3 + i) * bow - bow * Math.cos(i),
    ));
    parts.push(part(tube(pts, { radius: 0.0021, taper: 0.5, segments: 12, radial: 3 }), {
      low: 0x12222a, high: 0x426a78, glow: 0.22, bend: byHeight,
    }));
    const curve = new THREE.CatmullRomCurve3(pts);
    const beads = 9;
    for (let k = 1; k <= beads; k += 1) {
      const at = curve.getPointAt(k / beads);
      const bead = new THREE.OctahedronGeometry(k === beads ? 0.0125 : randRange(rng, 0.005, 0.009));
      bead.scale(1, 1.5, 1);
      bead.translate(at.x, at.y, at.z);
      parts.push(part(bead, { low: 0xe4fbff, glow: 1, bend: clamp01(at.y) }));
    }
  }
  return mergeParts(parts);
}

function buildWorms(rng) {
  const parts = [];
  const tubes = 6 + rng.randrange(4);
  for (let i = 0; i < tubes; i += 1) {
    const a = rng.random() * TAU;
    const d = Math.sqrt(rng.random()) * 0.24;
    const h = randRange(rng, 0.42, 0.84);
    const r = randRange(rng, 0.03, 0.046);
    const lx = Math.cos(a) * 0.14 * h;
    const lz = Math.sin(a) * 0.14 * h;
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    const pts = [
      new THREE.Vector3(x, -0.04, z),
      new THREE.Vector3(x + lx * 0.4, h * 0.5, z + lz * 0.4),
      new THREE.Vector3(x + lx, h, z + lz),
    ];
    parts.push(part(tube(pts, { radius: r, taper: 1.12, segments: 4, radial: 6 }), {
      low: 0x4c473e, high: 0xd8cfb8, bend: (px, y) => y * 0.3,
    }));
    const plume = new THREE.ConeGeometry(r * 2.3, 0.2, 8, 2, true);
    plume.rotateX(Math.PI);
    plume.translate(x + lx, h + 0.075, z + lz);
    parts.push(part(plume, {
      low: 0x6d101f, high: 0xff4a56, bend: h * 0.3, shy: -1,
      glow: (px, y) => smoothstep(h, h + 0.17, y),
    }));
  }
  return mergeParts(parts);
}

function buildSpire(rng) {
  const parts = [];
  const shards = 4 + rng.randrange(4);
  for (let i = 0; i < shards; i += 1) {
    const h = i === 0 ? 1 : randRange(rng, 0.22, 0.68);
    const r = h * randRange(rng, 0.055, 0.085) + 0.012;
    const a = (i / shards) * TAU + rng.random();
    const tilt = i === 0 ? randRange(rng, 0, 0.08) : randRange(rng, 0.16, 0.5);
    const shaft = new THREE.CylinderGeometry(r * 0.72, r, h * 0.84, 6, 3);
    shaft.translate(0, h * 0.42, 0);
    const point = new THREE.ConeGeometry(r * 0.72, h * 0.16, 6, 1);
    point.translate(0, h * 0.92, 0);
    for (const src of [shaft, point]) {
      // Crystals keep their corners, so these stay faceted.
      const geo = src.toNonIndexed();
      src.dispose();
      geo.rotateZ(tilt);
      geo.rotateY(a);
      geo.translate(Math.cos(a) * r * 0.9, -0.03, -Math.sin(a) * r * 0.9);
      geo.computeVertexNormals();
      parts.push(part(geo, { low: 0x130f24, high: 0x7d6cab, glow: (x, y) => 0.07 + Math.pow(clamp01(y / h), 2.4) * 0.75 }));
    }
  }
  return mergeParts(parts);
}

function buildSpark(rng) {
  const parts = [];
  const buds = 11 + rng.randrange(5);
  for (let i = 0; i < buds; i += 1) {
    const a = rng.random() * TAU;
    const d = Math.sqrt(rng.random());
    const h = randRange(rng, 0.03, 0.2);
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    const bud = new THREE.OctahedronGeometry(randRange(rng, 0.018, 0.045));
    bud.translate(x, h, z);
    parts.push(part(bud, { low: 0xdafff0, glow: randRange(rng, 0.45, 1), bend: h }));
    parts.push(part(ribbon([new THREE.Vector3(x, -0.06, z), new THREE.Vector3(x, h, z)], 0.012, 0.006, a), {
      low: 0x17302c, high: 0x2f5a52, bend: byHeight,
    }));
  }
  return mergeParts(parts);
}

const BUILDERS = {
  grass: buildGrass,
  anemone: buildAnemone,
  cap: buildCap,
  pen: buildPen,
  fern: buildFern,
  glass: buildGlass,
  lantern: buildLantern,
  veil: buildVeil,
  worm: buildWorms,
  spire: buildSpire,
  spark: buildSpark,
};

/* --------------------------------------------------------------- the shader */

const VERTEX_COMMON = /* glsl */ `
  attribute vec3 aPart;    // light given off, lean, how it hides
  attribute vec3 aLight;   // the colour of this plant's own light
  attribute vec4 aLife;    // phase, breath rate, temper, strength
  uniform float uGardenTime;
  uniform float uGardenReach;
  uniform float uGardenAdapt;
  uniform float uGardenRing;
  uniform vec3 uGardenEye;
  uniform vec4 uGardenBoat;
  uniform vec4 uGardenPing;
  uniform vec4 uGardenLamp;
  uniform vec3 uGardenAim;
  uniform vec4 uGardenStir[${GARDEN.stirs}];
  varying vec3 vGardenLight;`;

const VERTEX_BODY = /* glsl */ `
  vec3 transformed = vec3(position);
  {
    vec3 root = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
    // Plants sprout as you come into range instead of popping.
    float near = 1.0 - smoothstep(uGardenReach * 0.76, uGardenReach, distance(root.xz, uGardenEye.xz));

    // Everything that has moved past here lately, the boat most of all.
    vec3 away = root - uGardenBoat.xyz;
    float woke = exp(-dot(away, away) * 0.0042) * uGardenBoat.w;
    for (int i = 0; i < ${GARDEN.stirs}; i += 1) {
      vec4 s = uGardenStir[i];
      vec3 d = root - s.xyz;
      float age = uGardenTime - s.w;
      woke += exp(-dot(d, d) * 0.007) * exp(-max(age, 0.0) * 0.55) * step(0.0, age);
    }
    woke = min(woke, 1.5);

    // A ping's front goes by, and what it crossed rings for a few seconds.
    float since = uGardenTime - uGardenPing.w - distance(root, uGardenPing.xyz) / ${PING_SPEED.toFixed(1)};
    float rung = since > 0.0 ? exp(-since * 0.75) * uGardenRing : 0.0;

    // Floodlights: how squarely this plant is standing in the beam.
    vec3 fromLamp = root - uGardenLamp.xyz;
    float span = max(length(fromLamp), 0.01);
    float beam = uGardenLamp.w > 0.5
      ? smoothstep(0.76, 0.94, dot(fromLamp / span, uGardenAim)) * (1.0 - smoothstep(uGardenLamp.w * 0.35, uGardenLamp.w * 0.95, span))
      : 0.0;
    float timid = max(-aLife.z, 0.0);
    float bold = max(aLife.z, 0.0);
    float hide = clamp(max(beam * 1.2, woke * 0.7), 0.0, 1.0) * timid;

    // Tentacles fold in; plumes thin out and slide down into their tubes.
    float fold = max(aPart.z, 0.0) * hide;
    float slide = max(-aPart.z, 0.0) * hide;
    transformed.xz *= 1.0 - fold * 0.72;
    transformed.y -= fold * 0.34 * transformed.y;
    transformed -= normalize(objectNormal + vec3(0.0001)) * slide * 0.05;
    transformed.y -= slide * 0.2;

    // The current, and the shove of a hull going past.
    float b = aPart.y;
    float ph = uGardenTime * (0.55 + aLife.y * 0.35) + root.x * 0.06 + root.z * 0.047;
    vec3 push = vec3(
      sin(ph + b * 2.1) * 0.1 + sin(ph * 2.7 + b * 4.0) * 0.02,
      0.0,
      cos(ph * 0.83 + b * 1.7) * 0.08) * b * b;
    float shove = exp(-dot(away, away) * 0.018) * uGardenBoat.w;
    if (shove > 0.01) {
      vec3 local = away * mat3(instanceMatrix);
      push.xz += normalize(local.xz + vec2(0.0001)) * shove * b * 0.42;
      push.y -= shove * b * b * 0.16;
    }
    transformed = (transformed + push) * near;

    // Light runs up the plant in slow beats rather than blinking on and off.
    float breath = 0.6 + 0.4 * sin(uGardenTime * aLife.y + aLife.x - b * 4.2);
    float lit = aLife.w * near * uGardenAdapt
      * (breath + bold * woke * 1.9 + rung * 2.4) * (1.0 - hide * 0.92);
    vGardenLight = aLight * (aPart.x * lit);
  }`;

function gardenMaterial(uniforms) {
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.68,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  material.name = "garden";
  material.userData.shaderTag = "garden";
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_COMMON}`)
      .replace("#include <begin_vertex>", VERTEX_BODY);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vGardenLight;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n  totalEmissiveRadiance += vGardenLight;");
  };
  return material;
}

/* --------------------------------------------------------------- the system */

export class Garden {
  constructor(game) {
    this.game = game;
    this.seed = game.seed >>> 0;
    this.time = 0;
    this.head = 0;
    this.stirTimer = 0;
    this.hunterTimer = 0;
    this.tierTimer = 0;
    this.tier = 2;
    // 0 asleep to 1 remembering: how much more the sea glows for being read.
    this.bloom = 0;
    this.offs = [];
    this.cells = new Map();
    this.here = { x: Infinity, z: Infinity, settled: false };
    this.planted = 0;

    this.group = new THREE.Group();
    this.group.name = "garden";
    this.group.matrixAutoUpdate = false;
    game.scene.add(this.group);

    const stirs = [];
    for (let i = 0; i < GARDEN.stirs; i += 1) stirs.push(new THREE.Vector4(0, 0, 0, 1e6));
    this.stirs = stirs;
    this.uniforms = {
      uGardenTime: { value: 0 },
      uGardenReach: { value: GARDEN.reach * GARDEN.cell },
      uGardenAdapt: { value: 1 },
      uGardenRing: { value: 0 },
      uGardenEye: { value: new THREE.Vector3() },
      uGardenBoat: { value: new THREE.Vector4(0, 0, 0, 0) },
      uGardenPing: { value: new THREE.Vector4(0, 0, 0, 1e6) },
      uGardenLamp: { value: new THREE.Vector4(0, 0, 0, 0) },
      uGardenAim: { value: new THREE.Vector3(0, 0, 1) },
      uGardenStir: { value: stirs },
    };
    this.material = gardenMaterial(this.uniforms);

    this._buildMeshes();
    this._buildLightMap();

    const bus = game.bus;
    if (bus) {
      const at = (e) => { if (e && e.point) this.stir(e.point); };
      this.offs.push(bus.on("combat:hit", at));
      this.offs.push(bus.on("fish:captured", (e) => { if (e && e.fish) this.stir(e.fish.position); }));
      this.offs.push(bus.on("creature:attack", (e) => { if (e && e.creature) this.stir(e.creature.position); }));
      this.offs.push(bus.on("creature:killed", (e) => { if (e && e.creature) this.stir(e.creature.position); }));
      this.offs.push(bus.on("sonar:ping", () => this.ring()));
    }
  }

  _buildMeshes() {
    const cells = Math.ceil(Math.PI * (GARDEN.reach + 1) * (GARDEN.reach + 1));
    this.slots = [];
    for (const id of KIND_IDS) {
      const kind = GARDEN_KINDS[id];
      const cap = Math.ceil((cells * kind.per[1]) / kind.shapes);
      for (let s = 0; s < kind.shapes; s += 1) {
        const geo = BUILDERS[id](makeRng(this.seed, "garden-shape", id, s), s);
        const light = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
        const life = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
        light.setUsage(THREE.DynamicDrawUsage);
        life.setUsage(THREE.DynamicDrawUsage);
        geo.setAttribute("aLight", light);
        geo.setAttribute("aLife", life);
        const mesh = new THREE.InstancedMesh(geo, this.material, cap);
        mesh.name = `garden-${id}-${s}`;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
        mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled = false;
        mesh.count = 0;
        mesh.matrixAutoUpdate = false;
        this.group.add(mesh);
        this.slots.push({ id, shape: s, mesh, light, life, cap });
      }
    }
  }

  _buildLightMap() {
    const n = GARDEN.map;
    this.pool = new Float32Array(n * n * 3);
    this.lightMap = new THREE.DataTexture(new Uint8Array(n * n * 4), n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.lightMap.minFilter = THREE.LinearFilter;
    this.lightMap.magFilter = THREE.LinearFilter;
    this.lightMap.wrapS = THREE.ClampToEdgeWrapping;
    this.lightMap.wrapT = THREE.ClampToEdgeWrapping;
    this.lightMap.generateMipmaps = false;
    this.lightMap.needsUpdate = true;
    // Origin x and z, metres to texture space, and overall strength.
    this.lightFrame = new THREE.Vector4(0, 0, 1 / GARDEN.span, 0);
  }

  /* ------------------------------------------------------------- one cell */

  /* Everything that grows in cell (gx, gz), as typed arrays ready to be
     copied. Kept while the cell is in range, so crossing a cell line costs
     nine new cells and not seventy. */
  _grow(gx, gz) {
    const world = this.game.world;
    const cell = GARDEN.cell;
    const station = world.stationPosition;
    const slots = this.slots.map(() => ({ n: 0, mats: [], tint: [], light: [], life: [] }));
    const splats = [];

    // Bare silt here and overgrown there, read once for the cell's middle.
    const lush = lushness(this.seed, (gx + 0.5) * cell, (gz + 0.5) * cell);

    for (let k = 0; k < KIND_IDS.length; k += 1) {
      const id = KIND_IDS[k];
      const kind = GARDEN_KINDS[id];
      const rng = makeRng(this.seed, "garden", id, gx, gz);
      const want = Math.round(randInt(rng, kind.per[0], kind.per[1]) * lerp(0.22, 1, lush));
      const first = this.slots.findIndex((s) => s.id === id);
      let cx = 0;
      let cz = 0;
      let left = 0;
      for (let i = 0; i < want; i += 1) {
        // Draw every number before deciding, so one plant refused by a slope
        // does not reshuffle all the plants after it.
        if (left <= 0) {
          cx = (gx + rng.random()) * cell;
          cz = (gz + rng.random()) * cell;
          left = 2 + rng.randrange(7);
        }
        left -= 1;
        const a = rng.random() * TAU;
        const d = Math.sqrt(rng.random()) * kind.clump;
        const chance = rng.random();
        const grown = Math.pow(rng.random(), 1.35);
        const yaw = rng.random() * TAU;
        const tipX = randRange(rng, -kind.lean, kind.lean);
        const tipZ = randRange(rng, -kind.lean, kind.lean);
        const shape = rng.randrange(kind.shapes);
        const phase = rng.random() * TAU;
        const tone = randRange(rng, 0.7, 1.25);
        const vigour = randRange(rng, 0.55, 1.2);

        const x = cx + Math.cos(a) * d;
        const z = cz + Math.sin(a) * d;
        if (x * x + z * z > SEA.worldRadius * SEA.worldRadius || world.seabed.kept(x, z)) continue;
        const y = world.heightAt(x, z);
        const depth = -y;
        if (chance >= suits(kind, depth)) continue;
        world.normalAt(x, z, _normal);
        // Low things will hold to a cliff. Anything tall wants a floor.
        if (_normal.y < kind.cling) continue;
        const size = lerp(kind.size[0], kind.size[1], grown);
        const sx = x - station.x;
        const sz = z - station.z;
        if (size > STATION_TALL && sx * sx + sz * sz < GARDEN.keepOff * GARDEN.keepOff * 4) continue;
        if (sx * sx + sz * sz < 14 * 14) continue;

        const slot = slots[first + shape];
        // Out from the ground first, then up toward where the light used to be.
        _up.copy(_normal).multiplyScalar(0.7);
        _up.y += 0.45;
        _up.normalize();
        _e.set(tipX, yaw, tipZ);
        _q.setFromUnitVectors(UP, _up).multiply(_turn.setFromEuler(_e));
        _pos.set(x, y, z);
        _scale.set(size * randRange(rng, 0.88, 1.12), size, size * randRange(rng, 0.88, 1.12));
        _m.compose(_pos, _q, _scale);
        for (let j = 0; j < 16; j += 1) slot.mats.push(_m.elements[j]);
        slot.tint.push(tone, tone * randRange(rng, 0.92, 1.06), tone * randRange(rng, 0.9, 1.1));

        // Brighter the further down: the water there gives less of it back.
        const strength = kind.light * vigour * smoothstep(20, 340, depth + kind.light * 14)
          * lerp(1, 2.9, smoothstep(420, 1080, depth));
        _colour.setHex(lightAt(depth, rng));
        slot.light.push(_colour.r, _colour.g, _colour.b);
        slot.life.push(phase, kind.rate * randRange(rng, 0.7, 1.3), kind.temper, strength);
        slot.n += 1;

        const pool = strength * kind.pool;
        if (pool > 0.03) {
          splats.push(x, z, clamp(size * 0.85, 2.4, 9), _colour.r * pool, _colour.g * pool, _colour.b * pool);
        }
      }
    }

    return {
      slots: slots.map((s) => ({
        n: s.n,
        mats: new Float32Array(s.mats),
        tint: new Float32Array(s.tint),
        light: new Float32Array(s.light),
        life: new Float32Array(s.life),
      })),
      splats: new Float32Array(splats),
    };
  }

  /* Lay the window around cell (cx, cz) into the instance buffers. */
  _compose(cx, cz) {
    const reach = GARDEN.reach;
    const lim = Math.ceil(reach);
    const share = SHARE[this.tier];
    const used = this.slots.map(() => 0);
    const live = new Set();
    this.pool.fill(0);
    const n = GARDEN.map;
    const step = GARDEN.span / n;
    // Snapped to whole cells, which are whole texels, so the light never swims.
    const ox = (cx + 0.5) * GARDEN.cell - GARDEN.span / 2;
    const oz = (cz + 0.5) * GARDEN.cell - GARDEN.span / 2;

    for (let gz = cz - lim; gz <= cz + lim; gz += 1) {
      for (let gx = cx - lim; gx <= cx + lim; gx += 1) {
        const dx = gx - cx;
        const dz = gz - cz;
        if (dx * dx + dz * dz > (reach + 0.5) * (reach + 0.5)) continue;
        const key = `${gx},${gz}`;
        live.add(key);
        let cell = this.cells.get(key);
        if (!cell) {
          cell = this._grow(gx, gz);
          this.cells.set(key, cell);
        }
        for (let s = 0; s < this.slots.length; s += 1) {
          const from = cell.slots[s];
          if (!from.n) continue;
          const slot = this.slots[s];
          const at = used[s];
          const take = Math.min(Math.ceil(from.n * share), slot.cap - at);
          if (take <= 0) continue;
          slot.mesh.instanceMatrix.array.set(from.mats.subarray(0, take * 16), at * 16);
          slot.mesh.instanceColor.array.set(from.tint.subarray(0, take * 3), at * 3);
          slot.light.array.set(from.light.subarray(0, take * 3), at * 3);
          slot.life.array.set(from.life.subarray(0, take * 4), at * 4);
          used[s] = at + take;
        }
        this._splat(cell.splats, ox, oz, step, n);
      }
    }

    let total = 0;
    for (let s = 0; s < this.slots.length; s += 1) {
      const slot = this.slots[s];
      slot.mesh.count = used[s];
      slot.mesh.visible = used[s] > 0;
      total += used[s];
      if (!used[s]) continue;
      slot.mesh.instanceMatrix.needsUpdate = true;
      slot.mesh.instanceColor.needsUpdate = true;
      slot.light.needsUpdate = true;
      slot.life.needsUpdate = true;
    }
    this.planted = total;
    for (const key of this.cells.keys()) if (!live.has(key)) this.cells.delete(key);

    /* Eight bits is not many for a glow that spends most of its life near
       black, so store the square root and square it again in the shader. */
    const data = this.lightMap.image.data;
    const pool = this.pool;
    for (let i = 0, j = 0; j < pool.length; i += 4, j += 3) {
      data[i] = Math.min(255, Math.sqrt(pool[j]) * 180);
      data[i + 1] = Math.min(255, Math.sqrt(pool[j + 1]) * 180);
      data[i + 2] = Math.min(255, Math.sqrt(pool[j + 2]) * 180);
      data[i + 3] = 255;
    }
    this.lightMap.needsUpdate = true;
    this.lightFrame.x = ox;
    this.lightFrame.y = oz;
  }

  _splat(splats, ox, oz, step, n) {
    const pool = this.pool;
    for (let i = 0; i < splats.length; i += 6) {
      const px = (splats[i] - ox) / step - 0.5;
      const pz = (splats[i + 1] - oz) / step - 0.5;
      const r = splats[i + 2] / step;
      const x0 = Math.max(0, Math.ceil(px - r));
      const x1 = Math.min(n - 1, Math.floor(px + r));
      const z0 = Math.max(0, Math.ceil(pz - r));
      const z1 = Math.min(n - 1, Math.floor(pz + r));
      for (let z = z0; z <= z1; z += 1) {
        for (let x = x0; x <= x1; x += 1) {
          const d = ((x - px) * (x - px) + (z - pz) * (z - pz)) / (r * r);
          if (d >= 1) continue;
          const w = (1 - d) * (1 - d);
          const at = (z * n + x) * 3;
          pool[at] += splats[i + 3] * w;
          pool[at + 1] += splats[i + 4] * w;
          pool[at + 2] += splats[i + 5] * w;
        }
      }
    }
  }

  /* --------------------------------------------------------------- reacting */

  /* Something moved here, now. */
  stir(pos) {
    if (!pos) return;
    this.stirs[this.head].set(pos.x, pos.y, pos.z, this.time);
    this.head = (this.head + 1) % GARDEN.stirs;
  }

  /* A ping leaves the boat: everything its front crosses will ring. */
  ring(from) {
    const p = from || (this.game.sub && this.game.sub.position);
    if (!p) return;
    this.uniforms.uGardenPing.value.set(p.x, p.y, p.z, this.time);
    this.uniforms.uGardenRing.value = 1;
  }

  update(dt, eye) {
    const game = this.game;
    const sub = game.sub;
    if (!sub || !eye) return;
    this.time += dt;
    const u = this.uniforms;
    u.uGardenTime.value = this.time;
    u.uGardenEye.value.copy(eye);

    const speed = sub.speed || 0;
    const near = u.uGardenBoat.value;
    near.set(sub.position.x, sub.position.y, sub.position.z, near.w + (clamp01(speed / 5) - near.w) * Math.min(1, dt * 1.6));

    const lampRange = sub.lightsOn && game.stats ? game.stats.lightRange : 0;
    u.uGardenLamp.value.set(sub.position.x, sub.position.y, sub.position.z, lampRange);
    if (sub.forward) u.uGardenAim.value.copy(sub.forward(_fwd));
    // With the floods cut your eyes open up, and so does everything else.
    const want = (lampRange > 0 ? 0.92 : 1.32) * (1 + this.bloom * 0.55);
    u.uGardenAdapt.value += (want - u.uGardenAdapt.value) * Math.min(1, dt * 1.4);
    this.lightFrame.w = u.uGardenAdapt.value;

    this.stirTimer -= dt;
    if (this.stirTimer <= 0 && speed > 0.8) {
      this.stirTimer = STIR_EVERY;
      this.stir(sub.position);
    }
    this.hunterTimer -= dt;
    if (this.hunterTimer <= 0) {
      this.hunterTimer = HUNTER_EVERY;
      this._stirHunters(sub);
    }
    this.tierTimer -= dt;
    if (this.tierTimer <= 0) {
      this.tierTimer = TIER_EVERY;
      const gov = game.governor;
      const tier = effectsTier(gov ? gov.mode : "auto", gov ? gov.scale : 1);
      if (tier !== this.tier) {
        this.tier = tier;
        this.here.x = Infinity;
      }
    }

    this._follow(eye);
  }

  /* A hunter crossing the garden lights a trail you can read from above. */
  _stirHunters(sub) {
    const all = this.game.creatures && this.game.creatures.all;
    if (!all) return;
    let told = 0;
    for (let i = 0; i < all.length && told < 2; i += 1) {
      const c = all[i];
      if (!c.alive || !c.position) continue;
      if (c.position.distanceToSquared(sub.position) > HUNTER_REACH * HUNTER_REACH) continue;
      if (c.velocity && c.velocity.lengthSq() < 1) continue;
      this.stir(c.position);
      told += 1;
    }
  }

  _follow(eye) {
    const world = this.game.world;
    const cx = Math.floor(eye.x / GARDEN.cell);
    const cz = Math.floor(eye.z / GARDEN.cell);
    /* The detailed ground takes a second to arrive after a jump. Until it has,
       heights come from the coarse sheet and are metres out, so anything
       planted on them is dug up and replanted once the real floor is there. */
    const reach = (GARDEN.reach + 1) * GARDEN.cell;
    const settled = !!world.nearHeights
      && Math.abs(eye.x - world.nearCentre.x) < world.nearHalf - reach
      && Math.abs(eye.z - world.nearCentre.y) < world.nearHalf - reach;
    if (cx === this.here.x && cz === this.here.z && settled === this.here.settled) return;
    if (settled !== this.here.settled) this.cells.clear();
    this.here.x = cx;
    this.here.z = cz;
    this.here.settled = settled;
    this._compose(cx, cz);
  }

  dispose() {
    for (const off of this.offs) if (typeof off === "function") off();
    this.offs.length = 0;
    for (const slot of this.slots) {
      slot.mesh.geometry.dispose();
      slot.mesh.dispose();
    }
    this.slots.length = 0;
    this.material.dispose();
    this.lightMap.dispose();
    this.cells.clear();
    if (this.group.parent) this.group.parent.remove(this.group);
  }
}
