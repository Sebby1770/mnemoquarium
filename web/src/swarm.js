/* The small fish: hundreds at a time, moving as one thing.
 *
 * The phrase decides which animals are worth catching, and there are never
 * more than a few dozen of those near you. Water with only a few dozen fish in
 * it reads as an aquarium. This is everything they eat — sprat in the sun,
 * lanternfish in the dark — too small for the hold and not for sale.
 *
 * A school is one instanced mesh and its fish never touch the CPU: each has a
 * seat in the ball, and the vertex shader works out where that seat is now,
 * which way it faces, and how far it has been shouldered aside by the boat. So
 * four hundred fish open round the glass and close behind you for the price of
 * one draw call. The school as a whole is steered here, like any animal. */

import * as THREE from "three";

import { SEA } from "./config.js";
import { effectsTier } from "./quality.js";
import { spindle } from "./geo.js";
import { mergeParts, part } from "./sprig.js";
import { TAU, clamp, clamp01, lerp, makeRng, randRange, smoothstep, wrapAngle } from "./util.js";

/* depth: where it lives. count: fish in a full school. ball: radius and half
   height in metres. light: null for a fish that only borrows yours. */
export const SCHOOLS = {
  sprat: {
    name: "Silver Sprat", depth: [5, 135], count: 460, size: [0.24, 0.42], ball: [8.5, 5.2], pace: 3.4,
    back: 0x35596e, belly: 0xf0f8fb, light: null, line: "too small to hold",
  },
  runner: {
    name: "Kelp Runner", depth: [70, 290], count: 240, size: [0.42, 0.74], ball: [12, 4], pace: 4.8,
    back: 0x27492c, belly: 0xe2cf72, light: null, line: "quicker than the beam",
  },
  lanternfish: {
    name: "Lanternfish", depth: [215, 620], count: 420, size: [0.2, 0.36], ball: [10, 6.4], pace: 2.7,
    back: 0x14222f, belly: 0x7fa9bd, light: 0x54dcff, line: "a light with a fish on it",
  },
  mirrorback: {
    name: "Mirrorback", depth: [520, 1040], count: 280, size: [0.26, 0.44], ball: [11, 7.5], pace: 2.1,
    back: 0x1b2430, belly: 0xb9d4e2, light: 0xa6f0ff, line: "it is watching you in all of them",
  },
  ember: {
    name: "Ember Shoal", depth: [930, 1660], count: 260, size: [0.22, 0.4], ball: [12, 9], pace: 1.5,
    back: 0x1a1022, belly: 0x6d4a72, light: 0xff9be0, line: "still warm, somehow",
  },
};

const PER_KIND = 2;            // schools of each kind kept near the boat
const SHARE = [0.4, 0.7, 1];   // of a full school, by effects tier
const NEAR = 38;               // metres: closest a school arrives
const FAR = 105;
const GONE = 165;              // and where it is let go
const TIER_EVERY = 1.5;

const _to = new THREE.Vector3();
const _fwd = new THREE.Vector3();

const VERTEX_COMMON = /* glsl */ `
  attribute vec3 aPart;
  attribute vec4 aSeat;    // how far out, how high, where round, how quick
  attribute vec3 aTrait;   // length, tone, a number of its own
  uniform float uSpin;
  uniform float uSwarmTime;
  uniform vec2 uBall;
  uniform float uTight;
  uniform vec3 uShove;     // the boat, from the middle of the school
  uniform float uShoveBy;
  uniform vec3 uSwarmLight;
  varying vec3 vSwarmGlow;
  varying float vSwarmTone;`;

/* Runs before the normals are used, and leaves `swarmAt` and the fish's own
   axes behind for the position block further down. */
const VERTEX_NORMAL = /* glsl */ `
  float around = aSeat.z + uSpin * aSeat.w / (0.32 + aSeat.x);
  float wide = uBall.x * uTight * aSeat.x;
  float ripple = sin(around * 2.0 + aSeat.z * 3.0 + uSwarmTime * 0.6);
  vec3 swarmAt = vec3(
    cos(around) * wide * (1.0 + 0.18 * sin(uSwarmTime * 0.23 + aSeat.y * 2.0)),
    aSeat.y * uBall.y * uTight * sqrt(max(0.05, 1.0 - aSeat.x * aSeat.x * 0.62)) + ripple * uBall.y * 0.13,
    sin(around) * wide);
  vec3 ahead = normalize(vec3(-sin(around), ripple * 0.22, cos(around)));

  // The boat parts the school. The nearer the hull, the harder they turn.
  vec3 off = swarmAt - uShove;
  float gap = length(off);
  float shoved = exp(-gap * gap / 46.0) * uShoveBy;
  vec3 out3 = off / max(gap, 0.2);
  swarmAt += out3 * shoved * 6.4;
  ahead = normalize(ahead + out3 * shoved * 2.2);

  float bank = sin(around * 3.0 + aTrait.z * 40.0) * 0.55;
  vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), ahead));
  vec3 over = cross(ahead, side);
  vec3 sideB = side * cos(bank) + over * sin(bank);
  vec3 overB = over * cos(bank) - side * sin(bank);
  mat3 fishTurn = mat3(sideB, overB, ahead);
  vec3 objectNormal = fishTurn * vec3(normal);`;

const VERTEX_BODY = /* glsl */ `
  // A tail beat that starts behind the gills and grows toward the fork.
  vec3 fish = position;
  float back = clamp(0.35 - fish.z, 0.0, 1.0);
  fish.x += sin(uSwarmTime * (9.0 + shoved * 9.0) + aTrait.z * 63.0 + fish.z * 4.5) * back * back * 0.2;
  vec3 transformed = swarmAt + fishTurn * (fish * aTrait.x);
  // Their lights go round the ball in waves, one fish waking the next.
  float wave = 0.5 + 0.5 * sin(uSwarmTime * 1.7 - around * 2.0 + aSeat.y * 2.6);
  vSwarmGlow = uSwarmLight * aPart.x * (0.25 + wave * wave * 1.5 + shoved * 2.4);
  vSwarmTone = aTrait.y;`;

/* A fish small enough that forty triangles is generous. Nose at +z. */
function buildFry(spec) {
  const body = spindle({
    length: 1, radius: 0.155, rings: 5, segments: 6, flattenX: 0.56, flattenY: 1.12,
    profile: (t) => Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.1)), 0.8) * (0.5 + t * 0.62),
  });
  // Dark along the back and pale under, painted rather than lit.
  const p = body.attributes.position;
  part(body, {
    low: spec.belly, high: spec.back,
    glow: (x, y, z) => (y < -0.02 && Math.sin(z * 34) > 0.1 ? 1 : 0),
  });
  const colour = body.attributes.color;
  const lowC = new THREE.Color(spec.belly);
  const highC = new THREE.Color(spec.back);
  const mix = new THREE.Color();
  for (let i = 0; i < p.count; i += 1) {
    mix.lerpColors(lowC, highC, smoothstep(-0.05, 0.1, p.getY(i)));
    colour.setXYZ(i, mix.r, mix.g, mix.b);
  }
  const tail = new THREE.BufferGeometry();
  tail.setAttribute("position", new THREE.Float32BufferAttribute([
    0, 0, -0.42, 0, 0.2, -0.68, 0, 0.02, -0.56,
    0, 0, -0.42, 0, -0.02, -0.56, 0, -0.2, -0.68,
    0, 0.13, 0.08, 0, 0.27, -0.12, 0, 0.12, -0.16,
  ], 3));
  tail.computeVertexNormals();
  part(tail, { low: spec.back, high: spec.back });
  return mergeParts([body, tail]);
}

class School {
  constructor(manager, id, slot) {
    const spec = SCHOOLS[id];
    this.manager = manager;
    this.id = id;
    this.spec = spec;
    this.rng = makeRng(manager.seed, "school", id, slot);
    this.position = new THREE.Vector3(0, 1e5, 0);
    this.heading = this.rng.random() * TAU;
    this.turn = 0;
    this.wander = 0;
    this.climb = 0;
    this.fear = 0;
    this.tight = 1;
    this.spin = this.rng.random() * 100;
    this.wait = slot * 2.5;    // seconds before it may arrive
    this.live = false;
    this.fade = 0;

    const geo = new THREE.InstancedBufferGeometry();
    const base = manager.fry(id);
    geo.index = base.index;
    for (const name of ["position", "normal", "color", "aPart"]) geo.setAttribute(name, base.attributes[name]);
    const n = spec.count;
    const seats = new Float32Array(n * 4);
    const traits = new Float32Array(n * 3);
    for (let i = 0; i < n; i += 1) {
      // Even through the ball, with nobody in the exact middle.
      seats[i * 4] = Math.sqrt(0.02 + this.rng.random() * 0.98);
      seats[i * 4 + 1] = this.rng.random() * 2 - 1;
      seats[i * 4 + 2] = this.rng.random() * TAU;
      seats[i * 4 + 3] = randRange(this.rng, 0.82, 1.18);
      traits[i * 3] = randRange(this.rng, spec.size[0], spec.size[1]);
      traits[i * 3 + 1] = randRange(this.rng, 0.78, 1.2);
      traits[i * 3 + 2] = this.rng.random();
    }
    geo.setAttribute("aSeat", new THREE.InstancedBufferAttribute(seats, 4));
    geo.setAttribute("aTrait", new THREE.InstancedBufferAttribute(traits, 3));
    geo.instanceCount = n;
    this.geometry = geo;

    this.uniforms = {
      uSpin: { value: 0 },
      uSwarmTime: manager.clock,
      uBall: { value: new THREE.Vector2(spec.ball[0], spec.ball[1]) },
      uTight: { value: 1 },
      uShove: { value: new THREE.Vector3(0, 1e4, 0) },
      uShoveBy: { value: 0 },
      uSwarmLight: { value: new THREE.Color(spec.light || 0x000000) },
    };
    if (spec.light) this.uniforms.uSwarmLight.value.multiplyScalar(2.6);
    this.material = swarmMaterial(this.uniforms, !!spec.light);
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.name = `school-${id}-${slot}`;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    manager.group.add(this.mesh);
  }

  /* Somewhere in its own band, out past clear sight, over a floor that is far
     enough down for a ball this size. `ahead` puts it in front of the boat. */
  place(sub, ahead) {
    const rng = this.rng;
    const spec = this.spec;
    const world = this.manager.game.world;
    for (let tries = 0; tries < 8; tries += 1) {
      const bearing = ahead
        ? Math.atan2(_fwd.x, _fwd.z) + randRange(rng, -0.42, 0.42)
        : rng.random() * TAU;
      const range = ahead ? randRange(rng, 26, 40) : randRange(rng, NEAR, FAR);
      const x = sub.position.x + Math.sin(bearing) * range;
      const z = sub.position.z + Math.cos(bearing) * range;
      if (x * x + z * z > SEA.worldRadius * SEA.worldRadius * 0.98) continue;
      const station = world.stationPosition;
      if (Math.hypot(x - station.x, z - station.z) < 44) continue;
      const floor = world.heightAt(x, z);
      const top = -Math.max(spec.depth[0], 3) - spec.ball[1];
      const bottom = Math.max(-spec.depth[1], floor + spec.ball[1] + 2.5);
      if (bottom >= top) continue;
      const y = clamp(sub.position.y + randRange(rng, -16, 14) * (ahead ? 0.3 : 1), bottom, top);
      // No use to anybody if it is a hundred metres overhead.
      if (Math.abs(y - sub.position.y) > 70) continue;
      this.position.set(x, y, z);
      this.heading = rng.random() * TAU;
      this.live = true;
      this.fade = 0;
      this.fear = 0;
      return true;
    }
    return false;
  }

  update(dt, sub, shoveBy) {
    const spec = this.spec;
    const depth = -sub.position.y;
    const wanted = depth > spec.depth[0] - 30 && depth < spec.depth[1] + 30;
    if (!this.live) {
      this.wait -= dt;
      if (wanted && this.wait <= 0) {
        this.wait = 1.5 + this.rng.random() * 3;
        const first = this.manager.first;
        if (this.place(sub, first)) this.manager.first = false;
      }
      this.mesh.visible = this.live;
      if (!this.live) return;
    }

    _to.copy(sub.position).sub(this.position);
    const range = _to.length();
    if (range > GONE || !wanted) {
      this.live = false;
      this.mesh.visible = false;
      this.wait = 0.5 + this.rng.random() * 3;
      return;
    }

    // Startled by a fast hull or a loud noise; calm again in a few seconds.
    const rush = clamp01((sub.speed - 5) / 9) * (1 - smoothstep(10, 30, range));
    this.fear = Math.max(rush, this.fear - dt * 0.22);
    this.tight += (lerp(1, 0.66, this.fear) - this.tight) * Math.min(1, dt * 1.8);
    this.spin += (dt * spec.pace * (1 + this.fear * 1.5)) / spec.ball[0];

    // The ball itself drifts, turns, and keeps off the floor.
    this.wander -= dt;
    if (this.wander <= 0) {
      this.wander = 3 + this.rng.random() * 6;
      this.turn = randRange(this.rng, -0.16, 0.16);
      this.climb = randRange(this.rng, -0.35, 0.35);
    }
    this.heading += this.turn * dt;
    if (this.fear > 0.3) {
      const flee = Math.atan2(-_to.x, -_to.z);
      this.heading += wrapAngle(flee - this.heading) * Math.min(1, dt * 0.9);
    }
    const go = spec.pace * lerp(0.28, 1.1, this.fear);
    this.position.x += Math.sin(this.heading) * go * dt;
    this.position.z += Math.cos(this.heading) * go * dt;
    const world = this.manager.game.world;
    const floor = world.heightAt(this.position.x, this.position.z) + spec.ball[1] + 2.5;
    const top = -Math.max(spec.depth[0], 3) - spec.ball[1];
    this.position.y += this.climb * dt;
    if (this.position.y < floor) this.position.y += (floor - this.position.y) * Math.min(1, dt * 1.2);
    if (this.position.y > top) this.position.y += (top - this.position.y) * Math.min(1, dt * 1.2);

    this.fade = Math.min(1, this.fade + dt * 0.5);
    this.mesh.position.copy(this.position);
    const u = this.uniforms;
    u.uSpin.value = this.spin;
    // Arrives as a loose cloud and gathers, instead of appearing.
    u.uTight.value = this.tight * lerp(1.7, 1, smoothstep(0, 1, this.fade));
    u.uShove.value.copy(_to);
    u.uShoveBy.value = shoveBy;
    this.geometry.instanceCount = Math.max(1, Math.floor(spec.count * SHARE[this.manager.tier] * smoothstep(0, 0.7, this.fade)));
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
    if (this.mesh.parent) this.mesh.parent.remove(this.mesh);
  }
}

function swarmMaterial(uniforms, lit) {
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff, vertexColors: true, roughness: 0.4, metalness: 0.18, side: THREE.DoubleSide,
  });
  material.userData.shaderTag = "swarm";
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_COMMON}`)
      .replace("#include <beginnormal_vertex>", VERTEX_NORMAL)
      .replace("#include <begin_vertex>", VERTEX_BODY);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vSwarmGlow;\nvarying float vSwarmTone;")
      .replace("#include <color_fragment>", "#include <color_fragment>\n  diffuseColor.rgb *= vSwarmTone;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n  totalEmissiveRadiance += vSwarmGlow;");
  };
  material.name = lit ? "swarm-lit" : "swarm";
  return material;
}

export class Swarm {
  constructor(game) {
    this.game = game;
    this.seed = game.seed >>> 0;
    this.clock = { value: 0 };
    this.tier = 2;
    this.tierTimer = 0;
    // The first school of a dive is put where a new pair of eyes will find it.
    this.first = true;
    this.group = new THREE.Group();
    this.group.name = "swarm";
    game.scene.add(this.group);
    this._fry = new Map();
    this.schools = [];
    for (const id of Object.keys(SCHOOLS)) {
      for (let i = 0; i < PER_KIND; i += 1) this.schools.push(new School(this, id, i));
    }
    this.offs = [];
    const bus = game.bus;
    if (bus) {
      this.offs.push(bus.on("station:undock", () => { this.first = true; }));
      this.offs.push(bus.on("combat:hit", (e) => { if (e && e.point) this.startle(e.point, 40); }));
      this.offs.push(bus.on("creature:attack", (e) => { if (e && e.creature) this.startle(e.creature.position, 30); }));
    }
  }

  fry(id) {
    let geo = this._fry.get(id);
    if (!geo) {
      geo = buildFry(SCHOOLS[id]);
      this._fry.set(id, geo);
    }
    return geo;
  }

  startle(point, radius) {
    for (const s of this.schools) {
      if (s.live && s.position.distanceToSquared(point) < radius * radius) s.fear = 1;
    }
  }

  update(dt) {
    const game = this.game;
    const sub = game.sub;
    if (!sub) return;
    this.clock.value += dt;
    this.tierTimer -= dt;
    if (this.tierTimer <= 0) {
      this.tierTimer = TIER_EVERY;
      const gov = game.governor;
      this.tier = effectsTier(gov ? gov.mode : "auto", gov ? gov.scale : 1);
    }
    if (sub.forward) sub.forward(_fwd);
    const shoveBy = 0.45 + clamp01((sub.speed || 0) / 8) * 0.55;
    for (let i = 0; i < this.schools.length; i += 1) this.schools[i].update(dt, sub, shoveBy);
  }

  /* The school the eye is on, if there is one: { name, line, distance }. */
  raycast(origin, dir, range) {
    let best = null;
    let bestAt = range;
    for (const s of this.schools) {
      if (!s.live) continue;
      _to.copy(s.position).sub(origin);
      const along = _to.dot(dir);
      if (along <= 0 || along >= bestAt) continue;
      const miss = _to.lengthSq() - along * along;
      const r = s.spec.ball[0] * 0.75;
      if (miss > r * r) continue;
      bestAt = along;
      best = s;
    }
    return best ? { id: best.id, name: best.spec.name, line: best.spec.line, distance: bestAt } : null;
  }

  dispose() {
    for (const off of this.offs) if (typeof off === "function") off();
    this.offs.length = 0;
    for (const s of this.schools) s.dispose();
    this.schools.length = 0;
    for (const geo of this._fry.values()) geo.dispose();
    this._fry.clear();
    if (this.group.parent) this.group.parent.remove(this.group);
  }
}
