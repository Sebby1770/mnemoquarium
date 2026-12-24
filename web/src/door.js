/* The door.
 *
 * An ordinary door, several times too big, standing by itself on the deepest
 * ground there is. It has been shut since the words came loose, and there is
 * light under it. When you have all of them it opens as you come near.
 *
 * No lamp hangs in it. The light is a painted surface and the patch it throws
 * on the silt is a second one, because a real light would mean recompiling
 * every material in the sea the first time anybody got this far. */

import * as THREE from "three";

import { mergeGeometries } from "./geo.js";
import { clamp01, damp, smootherstep, smoothstep } from "./util.js";

export const DOOR = { wide: 8, tall: 15, jamb: 1.3, deep: 1.8, seen: 460, opens: 74 };

const WARM = 0xffb978;
const THIN = "0.2";              // how much of the water's colour the light picks up: it has to stay warm
const SPILL = 34;                // metres of floor the light reaches
const ACROSS = 22;
const ALONG = 34;

function paint(geo, hex) {
  const c = new THREE.Color(hex);
  const n = geo.attributes.position.count;
  const colours = new Float32Array(n * 3);
  for (let i = 0; i < n; i += 1) c.toArray(colours, i * 3);
  geo.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  geo.deleteAttribute("uv");
  return geo;
}

function box(w, h, d, x, y, z, hex) {
  const geo = new THREE.BoxGeometry(w, h, d);
  geo.translate(x, y, z);
  return paint(geo, hex);
}

/* The frame: two posts, a lintel, and the thin moulding that makes it a door
   somebody once lived behind and not a monument. */
export function frameGeometry() {
  const { wide, tall, jamb, deep } = DOOR;
  const half = wide / 2;
  const wood = 0x5d6f70;
  const edge = 0x7d8f8e;
  const parts = [];
  for (const side of [-1, 1]) {
    parts.push(box(jamb, tall + jamb, deep, side * (half + jamb / 2), (tall + jamb) / 2, 0, wood));
    parts.push(box(0.34, tall + 0.34, deep + 0.36, side * (half + jamb - 0.17), (tall + 0.34) / 2, 0, edge));
    parts.push(box(jamb + 0.5, 1.1, deep + 0.5, side * (half + jamb / 2), 0.55, 0, edge));
  }
  parts.push(box(wide + jamb * 2, jamb, deep, 0, tall + jamb / 2, 0, wood));
  parts.push(box(wide + jamb * 2 + 1.1, 0.5, deep + 0.9, 0, tall + jamb + 0.25, 0, edge));
  parts.push(box(wide, 0.3, deep, 0, 0.15, 0, edge));
  return mergeGeometries(parts);
}

/* The leaf, hung from its left edge at the origin: four panels and a knob. */
function leafGeometry() {
  const { wide, tall } = DOOR;
  const w = wide - 0.12;
  const h = tall - 0.35;
  const parts = [box(w, h, 0.4, w / 2, h / 2 + 0.3, 0, 0x47605f)];
  for (const face of [-1, 1]) {
    for (const [px, py, pw, ph] of [[0.29, 0.27, 0.32, 0.36], [0.71, 0.27, 0.32, 0.36], [0.29, 0.74, 0.32, 0.42], [0.71, 0.74, 0.32, 0.42]]) {
      parts.push(box(w * pw, h * ph, 0.1, w * px, h * py + 0.3, face * 0.24, 0x3a5150));
      parts.push(box(w * pw * 0.8, h * ph * 0.88, 0.12, w * px, h * py + 0.3, face * 0.27, 0x527070));
    }
    const knob = new THREE.SphereGeometry(0.34, 14, 10);
    knob.translate(w * 0.93, h * 0.47, face * 0.62);
    parts.push(paint(knob, 0xb08a4a));
    parts.push(box(0.5, 1.5, 0.08, w * 0.93, h * 0.47, face * 0.24, 0x8c6d3a));
  }
  return mergeGeometries(parts);
}

/* The steps up to it. They go down a good way into the silt, so it stands
   level on ground that does not. */
const STEPS = [
  { w: DOOR.wide + DOOR.jamb * 2 + 3.4, d: DOOR.deep + 4, top: 0.1 },
  { w: DOOR.wide + DOOR.jamb * 2 + 7, d: DOOR.deep + 8, top: -0.62 },
];

function stepGeometry() {
  return STEPS.map(({ w, d, top }) => box(w, 7, d, 0, top - 3.5, 0, 0x4a5a5e));
}

/* The light on the wood. Nothing in the scene shines on it, so what the open
   doorway does to each face near it is written onto the corners beforehand. */
function litBy(geo, shine) {
  const p = geo.attributes.position;
  const n = geo.attributes.normal;
  const fade = new Float32Array(p.count);
  for (let i = 0; i < p.count; i += 1) {
    fade[i] = Math.max(0, shine(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i)));
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", p);
  out.setAttribute("aFade", new THREE.BufferAttribute(fade, 1));
  if (geo.index) out.setIndex(geo.index);
  return out;
}

// The faces that look into the opening, brighter towards the light.
function onFrame(x, y, z, nx, ny) {
  if (Math.abs(x) > DOOR.wide / 2 + 0.02 || y > DOOR.tall + 0.02) return 0;
  return (nx * Math.sign(x) < -0.5 || Math.abs(ny) > 0.5 ? 1.5 : 0) * (z < 0 ? 1 : 0.5);
}

// The inside of the leaf, falling off away from the hinge. The mouldings that
// face the hinge catch it and the ones that face away do not.
function onLeaf(x, y, z, nx, ny, nz) {
  return (nx * -0.6 + nz * -0.8) * (0.95 - (x / DOOR.wide) * 0.72) * (1 - Math.abs(y / DOOR.tall - 0.45) * 0.7);
}

const PANE_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vAt;
  varying float vDist;
  void main() {
    vUv = uv;
    vAt = position;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vDist = length(mv.xyz);
    gl_Position = projectionMatrix * mv;
  }`;

/* What you see through it: more of them, one behind another, and the light at
   the far end. There is no room back there. Each point of the doorway works out
   where the line from your eye would meet each of the doors behind it.
   `uLeak` 0 is the open doorway, 1 is what gets round a shut one. */
const PANE_FRAG = /* glsl */ `
  uniform vec3 uWarm;
  uniform vec3 uAbsorb;
  uniform vec3 uEye;
  uniform float uGain;
  uniform float uTime;
  uniform float uLeak;
  varying vec2 vUv;
  varying vec3 vAt;
  varying float vDist;

  const vec2 OPENING = vec2(${(DOOR.wide / 2).toFixed(2)}, ${DOOR.tall.toFixed(2)});
  const float JAMB = ${DOOR.jamb.toFixed(2)};

  float within(vec2 p, vec2 size, float soft) {
    return smoothstep(size.x + soft, size.x - soft, abs(p.x))
      * smoothstep(-soft, soft, p.y) * smoothstep(size.y + soft, size.y - soft, p.y);
  }

  void main() {
    vec3 look = vAt - uEye;
    vec2 ray = look.xy / max(abs(look.z), 0.02);
    vec2 end = (vAt.xy + ray * 150.0 - vec2(0.0, OPENING.y * 0.46)) / 34.0;
    vec3 c = uWarm * (0.2 + 1.35 * exp(-dot(end, end)));
    for (int i = 4; i >= 1; i -= 1) {
      float deep = float(i) * 30.0 - 10.0;
      vec2 p = vAt.xy + ray * deep;
      float soft = fwidth(p.x) + fwidth(p.y) + 0.02;
      float hole = within(p, OPENING, soft);
      float frame = within(p, OPENING + JAMB, soft) * (1.0 - hole);
      // The edge that faces the light has the light on it.
      float lit = frame * within(p, OPENING + 0.4, soft);
      c = mix(c, uWarm * 0.07, frame);
      c += uWarm * lit * 0.55 / (1.0 + float(i) * 0.35);
    }
    // It moves a little, as if there were a curtain somewhere in there.
    c *= 0.9 + 0.1 * sin(vUv.y * 5.0 + uTime * 0.45 + sin(vUv.x * 4.0 + uTime * 0.27) * 1.4);
    float crack = smoothstep(0.02, 0.0, vUv.y) + 0.35 * smoothstep(0.012, 0.0, min(vUv.x, 1.0 - vUv.x));
    gl_FragColor = vec4(mix(c, uWarm * crack, uLeak) * uGain * exp(-uAbsorb * vDist * ${THIN}), 1.0);
  }`;

const SPILL_VERT = /* glsl */ `
  attribute float aFade;
  varying float vFade;
  varying float vDist;
  void main() {
    vFade = aFade;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vDist = length(mv.xyz);
    gl_Position = projectionMatrix * mv;
  }`;
const SPILL_FRAG = /* glsl */ `
  uniform vec3 uWarm;
  uniform vec3 uAbsorb;
  uniform float uGain;
  varying float vFade;
  varying float vDist;
  void main() {
    gl_FragColor = vec4(uWarm * vFade * uGain * exp(-uAbsorb * vDist * ${THIN}), 1.0);
  }`;

const _eye = new THREE.Vector3();

export class Door {
  constructor(game, site) {
    this.game = game;
    this.site = site;
    this.time = 0;
    this.swing = 0;              // 0 shut, 1 standing open
    this.opening = false;
    this.settled = 0;

    this.object = new THREE.Group();
    this.object.name = "door";
    this.object.position.set(site.x, -site.depth, site.z);
    this.object.rotation.y = site.yaw;
    this.object.visible = false;

    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.04 });
    this.frame = new THREE.Mesh(mergeGeometries([frameGeometry(), ...stepGeometry()]), this.material);
    this.leaf = new THREE.Mesh(leafGeometry(), this.material);
    this.leaf.position.set(-DOOR.wide / 2 + 0.06, 0, 0.3);

    const absorb = (game.water && game.water.uniforms && game.water.uniforms.uAbsorb) || { value: new THREE.Vector3() };
    const warm = { value: new THREE.Color(WARM) };

    const pane = new THREE.PlaneGeometry(DOOR.wide, DOOR.tall, 1, 1);
    pane.translate(0, DOOR.tall / 2 + 0.3, -0.2);
    this.light = new THREE.Mesh(pane, new THREE.ShaderMaterial({
      vertexShader: PANE_VERT,
      fragmentShader: PANE_FRAG,
      uniforms: {
        uWarm: warm,
        uAbsorb: absorb,
        uEye: { value: new THREE.Vector3(0, 5, 40) },
        uGain: { value: 0 },
        uTime: { value: 0 },
        uLeak: { value: 1 },
      },
      side: THREE.DoubleSide,
      fog: false,
    }));

    this.spill = new THREE.Mesh(this._fan(), new THREE.ShaderMaterial({
      vertexShader: SPILL_VERT,
      fragmentShader: SPILL_FRAG,
      uniforms: { uWarm: warm, uAbsorb: absorb, uGain: { value: 0 } },
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    }));
    this.spill.renderOrder = 1;
    this.spill.frustumCulled = false;
    // Drawn over surfaces that are already there, so it has to win the tie.
    this.spill.material.polygonOffset = true;
    this.spill.material.polygonOffsetFactor = -2;
    this.spill.material.polygonOffsetUnits = -8;
    this.onFrame = new THREE.Mesh(litBy(frameGeometry(), onFrame), this.spill.material);
    this.onLeaf = new THREE.Mesh(litBy(this.leaf.geometry, onLeaf), this.spill.material);
    this.onFrame.renderOrder = this.onLeaf.renderOrder = 1;
    this.leaf.add(this.onLeaf);

    this.object.add(this.frame, this.leaf, this.light, this.spill, this.onFrame);
    game.scene.add(this.object);
  }

  /* The patch of light on the silt: a fan that widens as it goes. */
  _fan() {
    const position = [];
    const fade = [];
    const index = [];
    for (let j = 0; j <= ALONG; j += 1) {
      const v = (j / ALONG) ** 1.6;       // closer together where the steps are
      for (let i = 0; i <= ACROSS; i += 1) {
        const u = (i / ACROSS) * 2 - 1;
        position.push(u * (DOOR.wide / 2 + v * 11), 0, 0.9 + v * SPILL);
        fade.push((1 - v) ** 2 * smoothstep(1, 0.72 - v * 0.4, Math.abs(u)));
        if (i < ACROSS && j < ALONG) {
          const a = j * (ACROSS + 1) + i;
          index.push(a, a + ACROSS + 1, a + 1, a + 1, a + ACROSS + 1, a + ACROSS + 2);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    geo.setAttribute("aFade", new THREE.Float32BufferAttribute(fade, 1));
    geo.setIndex(index);
    return geo;
  }

  /* Stand it on the floor you can see. The near terrain is finer than the
     survey that chose the place, so this waits until it has streamed in. */
  _settle() {
    const world = this.game.world;
    const { x, z, yaw } = this.site;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    // On the highest ground under it, so none of the floor comes in at the door.
    let foot = -Infinity;
    const { w, d } = STEPS[0];
    for (const lx of [-w / 2, 0, w / 2]) {
      for (const lz of [-d / 2, 0, d / 2]) {
        foot = Math.max(foot, world.heightAt(x + lx * c + lz * s, z - lx * s + lz * c));
      }
    }
    this.object.position.y = foot + 0.3;
    const p = this.spill.geometry.attributes.position;
    for (let i = 0; i < p.count; i += 1) {
      const lx = p.getX(i);
      const lz = p.getZ(i);
      let y = world.heightAt(x + lx * c + lz * s, z - lx * s + lz * c) - this.object.position.y;
      for (const step of STEPS) if (Math.abs(lx) < step.w / 2 && lz < step.d / 2) y = Math.max(y, step.top);
      p.setY(i, y + 0.28);
    }
    p.needsUpdate = true;
  }

  get distance() {
    return this.object.position.distanceTo(this.game.sub.position);
  }

  update(dt, unlocked) {
    this.time += dt;
    const d = this.distance;
    this.object.visible = d < DOOR.seen;
    if (!this.object.visible) return;
    this.settled -= dt;
    if (this.settled <= 0 && d < 300) {
      this.settled = 1.5;
      this._settle();
    }

    const game = this.game;
    if (game.mode === "dive" && d < 60 && !unlocked) {
      game.teach("door-shut", "a door, by itself, on the bottom of the sea. it is shut. there is light under it.", "lore");
    }
    if (unlocked && !this.opening && d < DOOR.opens) {
      this.opening = true;
      if (game.audio) game.audio.sfx("door", { at: this.object.position });
      if (game.teach("door-open", "it opens for you. it is warm in there.", "lore")) game.toast("the door is open");
    }
    this.swing = this.opening ? Math.min(1, this.swing + dt / 6.5) : damp(this.swing, 0, 2, dt);
    const wide = smootherstep(0, 1, this.swing);
    this.leaf.rotation.y = -wide * 1.92;

    const open = clamp01(wide * 1.6);
    const u = this.light.material.uniforms;
    u.uTime.value = this.time;
    u.uLeak.value = 1 - open;
    u.uGain.value = 2.6 - open * 0.95;
    u.uEye.value.copy(this.object.worldToLocal(game.camera.getWorldPosition(_eye)));
    this.spill.material.uniforms.uGain.value = open * 0.5;
    this.spill.visible = this.onFrame.visible = this.onLeaf.visible = open > 0.01;
  }

  _local(sub) {
    const dx = sub.position.x - this.object.position.x;
    const dz = sub.position.z - this.object.position.z;
    const c = Math.cos(this.site.yaw);
    const s = Math.sin(this.site.yaw);
    return { x: dx * c - dz * s, y: sub.position.y - this.object.position.y, z: dx * s + dz * c };
  }

  /* Has the boat gone through it? */
  through(sub) {
    if (this.swing < 0.75 || !this.object.visible) return false;
    const p = this._local(sub);
    return Math.abs(p.x) < DOOR.wide / 2 && p.y > -0.5 && p.y < DOOR.tall && Math.abs(p.z) < 2.4;
  }

  /* Put the boat back outside, looking out at the sea with the light behind it. */
  stand(sub) {
    const { x, z, yaw } = this.site;
    sub.position.set(x + Math.sin(yaw) * 17, this.object.position.y + 6.5, z + Math.cos(yaw) * 17);
    sub.velocity.set(0, 0, 0);
    // The boat looks along -z, so facing away from the door is half a turn on.
    sub.yaw = yaw + Math.PI;
    sub.pitch = 0;
  }

  dispose() {
    for (const mesh of [this.frame, this.leaf, this.light, this.spill, this.onFrame, this.onLeaf]) mesh.geometry.dispose();
    for (const material of [this.material, this.light.material, this.spill.material]) material.dispose();
    if (this.object.parent) this.object.parent.remove(this.object);
  }
}
