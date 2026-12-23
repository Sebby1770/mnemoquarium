/* The shape of the sea floor. Pure: a phrase in, a depth out.
 *
 * It lives apart from world.js, which draws it, because more than the drawing
 * depends on it: where the words fell, where the door stands, how far it is to
 * the edge of the kelp. Those are promises about every sea there will ever be,
 * and they can only be kept if they can be checked without a GPU. */

import { SEA } from "./config.js";
import {
  TAU, clamp, clamp01, fbm2D, lerp, makeRng, randRange, ridge2D, smootherstep, smoothstep,
} from "./util.js";

/* A coarse map of the whole floor. Anything that has to be put somewhere, or
   pointed at from a long way off, is found by looking at this: siting eight
   words and a door costs four thousand height samples and not eighty thousand. */
const GRID = 66;
const REACH = 3800;

export function surveyFloor(heightAt, radius = REACH) {
  const step = (radius * 2) / GRID;
  const spots = [];
  for (let i = 0; i <= GRID; i += 1) {
    for (let j = 0; j <= GRID; j += 1) {
      const x = -radius + i * step;
      const z = -radius + j * step;
      if (x * x + z * z <= radius * radius) spots.push({ x, z, depth: -heightAt(x, z) });
    }
  }
  return { spots, step, heightAt };
}

/* The closest place on the map where the floor is at least this deep. */
export function nearestFloor(survey, from, depth) {
  let best = null;
  let bestD = Infinity;
  for (const spot of survey.spots) {
    if (spot.depth < depth) continue;
    const d = (spot.x - from.x) ** 2 + (spot.z - from.z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = spot;
    }
  }
  return best;
}

export class Seabed {
  constructor(seed) {
    this.seed = (seed >>> 0) || 1;
    const [x, , z] = SEA.stationPos;
    this.stationPosition = { x, z };

    /* Seeded shape parameters for the canyon — one per phrase, so a trench
       learned once stays learned. */
    const shapeRng = makeRng(this.seed, "deep-shape");
    const angle = shapeRng.random() * Math.PI;
    this.canyonCos = Math.cos(angle);
    this.canyonSin = Math.sin(angle);
    this.canyonPhaseA = shapeRng.random() * TAU;
    this.canyonPhaseB = shapeRng.random() * TAU;
    this.canyonPhaseC = shapeRng.random() * TAU;
    this.canyonAmpA = randRange(shapeRng, 150, 280);
    this.canyonAmpB = randRange(shapeRng, 70, 160);

    /* A margin, not a bowl. One direction is the shallow side — a broad
       continental shelf you can work for a long time — and the opposite side
       falls away early. Without this the depth is a pure function of distance
       from the Hull and every heading is the same journey. */
    const marginAngle = shapeRng.random() * TAU;
    this.marginCos = Math.cos(marginAngle);
    this.marginSin = Math.sin(marginAngle);

    /* A second trench arm, so the deep is a system rather than one ditch. */
    const armAngle = marginAngle + randRange(shapeRng, 0.7, 2.3);
    this.armCos = Math.cos(armAngle);
    this.armSin = Math.sin(armAngle);
    this.armPhase = shapeRng.random() * TAU;
    this.armAmp = randRange(shapeRng, 120, 240);

    /* Seamounts: isolated peaks off the deep floor. Some break up into the
       twilight, which makes them visible from a long way out and worth the
       swim. */
    this.seamounts = [];
    const mounts = 9 + shapeRng.randrange(4);
    for (let i = 0; i < mounts; i += 1) {
      const a = shapeRng.random() * TAU;
      const rad = lerp(700, SEA.worldRadius * 0.94, Math.sqrt(shapeRng.random()));
      this.seamounts.push({
        x: Math.cos(a) * rad,
        z: Math.sin(a) * rad,
        radius: randRange(shapeRng, 180, 420),
        height: randRange(shapeRng, 220, 760),
        sharp: randRange(shapeRng, 1.5, 2.6),
      });
    }
  }

  /* The map of this floor, drawn up the first time anybody asks for it. */
  survey() {
    this._survey = this._survey || surveyFloor((x, z) => this.height(x, z));
    return this._survey;
  }

  /* The analytic seabed. Pure, seeded, and deliberately band-limited: nothing
     in here has a wavelength shorter than about three terrain quads, so the
     mesh built from it never lies to the collision by more than a hand. */
  height(x, z) {
    const s = this.seed;
    const r = Math.sqrt(x * x + z * z);
    const R = SEA.worldRadius;

    /* Domain warp first. Sampling noise at a position that has itself been
       pushed around by noise is the cheapest way to stop a landscape reading
       as symmetrical blobs — it buys creases, overhangs in silhouette, and
       ridgelines that wander. */
    const wx = x + fbm2D((s ^ 0x51ed270b) >>> 0, x * 0.00042, z * 0.00042, 3) * 320;
    const wz = z + fbm2D((s ^ 0x1b56c4e9) >>> 0, x * 0.00042, z * 0.00042, 3) * 320;

    /* The margin. `along` runs from -1 deep in the shelf to +1 out over the
       basin, warped so the coastline is not a straight edge and offset so the
       Hull sits well inside the shallow side. */
    const along = clamp((x * this.marginCos + z * this.marginSin) / R - 0.28
      + fbm2D((s ^ 0x2f9a1c77) >>> 0, x * 0.00055, z * 0.00055, 3) * 0.2, -1, 1);
    const tDir = smootherstep(-0.34, 0.72, along);

    /* Distance still counts, but only a fifth as much on the shelf side as on
       the basin side. That is what buys a shallow half of the map you can work
       for a long time and a deep half that drops away early — instead of a
       single funnel where every heading is the same journey. */
    const radial = smootherstep(250, R * 0.95, r);
    let t = clamp01(radial * (0.22 + 0.78 * tDir) + tDir * 0.3);

    let depth = lerp(SEA.shelfDepth, SEA.trenchDepth, t);

    /* The shelf break: a real escarpment where the shelf gives up, rather than
       a gradient. It follows the warped margin, so it reads as a coastline you
       can fly along and navigate by. */
    const brk = smootherstep(0.20, 0.33, t) - smootherstep(0.33, 0.46, t) * 0.25;
    depth += brk * 210;

    /* Relief, quiet on the plains and violent on the slope. */
    const slopeBand = smoothstep(0.12, 0.42, t) * (1 - smoothstep(0.62, 0.92, t));
    const relief = lerp(7, 54, smoothstep(140, 1400, r)) + slopeBand * 70;
    depth += fbm2D(s, wx * 0.00171, wz * 0.00169, 5) * relief;

    // Rock ridges, strongest on the slope where the sediment has run off.
    const spine = lerp(10, 42, smoothstep(90, 1100, r)) * (0.45 + slopeBand);
    depth -= (ridge2D((s ^ 0x9e3779b9) >>> 0, wx * 0.0029, wz * 0.0031, 3) - 0.45) * spine;

    // Coarse grain, no finer than the near mesh can carry.
    depth += fbm2D((s + 4409) >>> 0, x * 0.0125, z * 0.0125, 2) * 3.1;

    /* Two trench arms that meet. Each is a meandering cut that deepens as it
       runs out, and both keep clear of the Hull so the approach stays flyable. */
    depth += this._trenchCut(x, z, r, this.canyonCos, this.canyonSin,
      this.canyonPhaseA, this.canyonPhaseB, this.canyonPhaseC,
      this.canyonAmpA, this.canyonAmpB, 130, 105, 330);
    depth += this._trenchCut(x, z, r, this.armCos, this.armSin,
      this.armPhase, this.armPhase * 1.7, this.armPhase * 0.6,
      this.armAmp, this.armAmp * 0.5, 92, 70, 240);

    /* Seamounts. Subtracted last among the features so a peak can stand in the
       middle of a trench and still be a peak. */
    for (let i = 0; i < this.seamounts.length; i += 1) {
      const m = this.seamounts[i];
      const dx = x - m.x;
      const dz = z - m.z;
      const d2 = (dx * dx + dz * dz) / (m.radius * m.radius);
      if (d2 < 9) depth -= m.height * Math.exp(-Math.pow(d2, m.sharp * 0.5));
    }

    // Flatten a pad under each outpost. Applied last so nothing eats it.
    depth = this._flattenPads(x, z, depth);
    if (this.terrace) depth = this._cutTerrace(x, z, depth);

    /* A tall seamount on a shallow bearing can otherwise punch through the
       surface, and there is no island in this game for it to become. */
    return -Math.max(depth, 16);
  }

  /* One meandering cut. Pulled out of sampleHeight so the trench system can
     have more than one arm without the function turning into a wall of maths. */
  _trenchCut(x, z, r, cos, sin, phaseA, phaseB, phaseC, ampA, ampB, width, near, far) {
    const across = x * cos - z * sin;
    const along = x * sin + z * cos;
    const meander = Math.sin(along * 0.0028 + phaseA) * ampA + Math.sin(along * 0.0011 + phaseB) * ampB;
    const halfWidth = width + Math.sin(along * 0.0017 + phaseC) * (width * 0.35);
    const offset = Math.abs(across - meander);
    const cut = 1 - smootherstep(halfWidth * 0.22, halfWidth, offset);
    if (cut <= 0) return 0;
    const sx = x - this.stationPosition.x;
    const sz = z - this.stationPosition.z;
    const clearStation = smoothstep(190, 560, Math.sqrt(sx * sx + sz * sz));
    return cut * clearStation * (near + far * smoothstep(300, 1800, r));
  }

  /* Every outpost needs somewhere flat to stand. */
  _flattenPads(x, z, depth) {
    let out = depth;
    const pads = this.pads || [[this.stationPosition.x, this.stationPosition.z, SEA.shelfDepth, 75, 265]];
    for (let i = 0; i < pads.length; i += 1) {
      const [px, pz, target, inner, outer] = pads[i];
      const dx = x - px;
      const dz = z - pz;
      const pad = 1 - smootherstep(inner, outer, Math.sqrt(dx * dx + dz * dz));
      if (pad > 0) out = lerp(out, target, pad * 0.92);
    }
    return out;
  }

  /* Level ground for one thing to stand on, facing `yaw`, and the way up to it
     cleared. The level is taken from the floor as it lay before, so this has to
     come after whatever chose the place and before anything is built. */
  level({ x, z, yaw }) {
    this.terrace = null;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    let sum = 0;
    for (const lx of [-7, 0, 7]) {
      for (const lz of [-5, 0, 7]) sum -= this.height(x + lx * cos + lz * sin, z - lx * sin + lz * cos);
    }
    this.terrace = { x, z, sin, cos, depth: sum / 9 };
    return this.terrace.depth;
  }

  _cutTerrace(x, z, depth) {
    const t = this.terrace;
    const dx = x - t.x;
    const dz = z - t.z;
    if (dx * dx + dz * dz > 6400) return depth;
    const ahead = dx * t.sin + dz * t.cos;
    const aside = dx * t.cos - dz * t.sin;
    const along = ahead - clamp(ahead, -2, 40);
    const pad = 1 - smootherstep(13, 36, Math.sqrt(aside * aside + along * along));
    if (pad <= 0) return depth;
    // Flat where the thing stands. Further out it only takes ground away: what
    // is in front may drop, but nothing in front may rise.
    const to = lerp(t.depth, Math.max(depth, t.depth), smoothstep(8, 18, ahead));
    return lerp(depth, to, pad);
  }

  /* The nearest place to x, z that is at least `room` metres from it. */
  clearOf(x, z, room) {
    const t = this.terrace;
    const dx = t ? x - t.x : room;
    const dz = t ? z - t.z : 0;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d >= room) return { x, z };
    return d < 1 ? { x: t.x + room, z: t.z } : { x: t.x + (dx / d) * room, z: t.z + (dz / d) * room };
  }

  /* Ground nothing may be put on or grow on: the terrace and the way up. */
  kept(x, z) {
    const t = this.terrace;
    if (!t) return false;
    const dx = x - t.x;
    const dz = z - t.z;
    const ahead = dx * t.sin + dz * t.cos;
    return ahead > -6 && ahead < 36 && Math.abs(dx * t.cos - dz * t.sin) < 9;
  }
}
