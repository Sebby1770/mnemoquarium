/* The window, and the boat around it.
 *
 * The old cockpit was a dozen black slabs hung off the camera, and it read as
 * a letterbox. This is one pressed-steel frame with a rubber seal and a ring of
 * bolts, and it is cut to fit: the hood drops behind the compass, the console
 * rises behind the gauges, and the dome sits round the sonar scope, wherever
 * the page has put them. The numbers stop floating and start being bolted on.
 *
 * `windowOutline` decides the shape in screen pixels and knows nothing about
 * three.js, so the promise that the frame never crosses itself or creeps over
 * the middle of the glass can be tested. The rest sweeps a cross-section along
 * that line.
 *
 * Everything here is written at the very front of the depth buffer and drawn
 * first, so the sea behind the metal is never shaded, and no strand of kelp
 * can poke through the wall. */

import * as THREE from "three";

import { TAU, clamp, clamp01, makeRng, randRange, smootherstep } from "./util.js";

export const GLASS_Z = 0.5;      // metres from the eye to the window
const RIM = 40;                  // pixels of moulded edge before flat steel
const BOLT_AT = 23;              // and how far out the bolts stand
const BOLT_EVERY = 74;
const MAX_BOLTS = 96;
const STEP = 8;                  // pixels between points along the edge
const TIGHTEST = 50;             // radius under which the moulding would fold

/* After the sky and the backdrop, which ignore depth, and before the sea, which
   can then skip everything the metal hides. */
const DRAW_FIRST = -500;

const RUBBER = 0x0c1012;
const STEEL = 0x8d9ba0;
const PAINT = 0x3b6470;
const PAINT_LOW = 0x2a4853;

/* The moulding, from the glass outward. a, b: [pixels out, millimetres proud].
   sea: how much of the light outside lands on this face. */
const STRIPS = [
  { a: [-3, -9], b: [2, 3], colour: RUBBER, sea: 0.85, rough: 0.72, metal: 0, worn: 0 },
  { a: [2, 3], b: [7, 4], colour: RUBBER, sea: 0.22, rough: 0.6, metal: 0, worn: 0 },
  { a: [7, 4], b: [9, -2], colour: 0x040607, sea: 0, rough: 0.95, metal: 0, worn: 0 },
  { a: [9, -2], b: [13, 8], colour: STEEL, sea: 0.5, rough: 0.34, metal: 0.5, worn: 1 },
  { a: [13, 8], b: [35, 9.5], colour: PAINT, sea: 0.03, rough: 0.5, metal: 0.16, worn: 1 },
  { a: [35, 9.5], b: [38, 4], colour: PAINT_LOW, sea: 0, rough: 0.6, metal: 0.16, worn: 0.4 },
  { a: [38, 4], b: [RIM, 4], colour: PAINT_LOW, sea: 0, rough: 0.66, metal: 0.12, worn: 0 },
];

/* ------------------------------------------------------------- the outline */

/* How wide a ramp has to be to climb `rise` without a bend tighter than the
   moulding can turn. */
const rampFor = (rise) => Math.max(40, Math.sqrt(6 * Math.abs(rise) * TIGHTEST));

function resample(points, step) {
  const n = points.length;
  let total = 0;
  const at = new Float64Array(n + 1);
  for (let i = 0; i < n; i += 1) {
    const [ax, ay] = points[i];
    const [bx, by] = points[(i + 1) % n];
    total += Math.hypot(bx - ax, by - ay);
    at[i + 1] = total;
  }
  const count = Math.max(12, Math.round(total / step));
  const out = [];
  let i = 0;
  for (let k = 0; k < count; k += 1) {
    const want = (k / count) * total;
    while (i < n - 1 && at[i + 1] < want) i += 1;
    const t = (want - at[i]) / Math.max(1e-6, at[i + 1] - at[i]);
    const [ax, ay] = points[i];
    const [bx, by] = points[(i + 1) % n];
    out.push([ax + (bx - ax) * t, ay + (by - ay) * t]);
  }
  return out;
}

/* The edge of the glass in screen pixels, y down, clockwise from the top left.
 *
 *   w, h    the screen
 *   hood    { x0, x1, y }  what hangs at the top: its sides and its underside
 *   left    { x, y }       the top right corner of what stands bottom left
 *   right   { x, y }       the top left corner of what stands bottom right
 *   deck    y              the top of what lies between them
 *   scope   { x, y, r }    the round thing in the middle, and how far its
 *                          surround reaches
 *
 * Any of them may be missing. A small screen has none, and gets a plain
 * rounded window. */
export function windowOutline({ w, h, hood = null, left = null, right = null, deck = null, scope = null }) {
  const small = Math.min(w, h) < 480;
  const side = small ? 3 : Math.max(8, Math.round(w * 0.008));
  const x0 = side;
  const x1 = w - side;
  const lid = small ? 3 : 9;
  const corner = clamp(Math.min(w, h) * 0.17, 34, 170);

  /* The top: along the lid, down a ramp, across under the hood. If there is no
     room for the ramps the whole lid comes down instead. */
  let topAt = () => lid;
  let topLeft = lid;
  if (hood) {
    const low = hood.y;
    const run = rampFor(low - lid);
    if (hood.x0 - run > x0 + corner * 0.8 && hood.x1 + run < x1 - corner * 0.8) {
      topAt = (x) => {
        const t = Math.min(clamp01((x - (hood.x0 - run)) / run), clamp01((hood.x1 + run - x) / run));
        return lid + (low - lid) * smootherstep(0, 1, t);
      };
    } else {
      topAt = () => low;
      topLeft = low;
    }
  }

  let sill = deck == null ? h - (small ? 3 : 11) : deck;
  let ends = [left, right].map((b) => (b && b.y < sill - 6 ? b : null));
  /* Where the dome's foot lands, if there is a dome. */
  const footOf = (at) => {
    if (!scope || scope.y - scope.r >= at - 10) return null;
    const reach = scope.r + TIGHTEST;
    const drop = scope.y - (at - TIGHTEST);
    if (Math.abs(drop) >= reach) return null;
    return { drop, out: Math.sqrt(reach * reach - drop * drop) };
  };
  let dome = footOf(sill);
  /* On a narrow screen the ramps would run into the dome, so the whole console
     stands at the height of its tallest end instead. */
  const crowded = dome && (
    (ends[0] && ends[0].x + rampFor(sill - ends[0].y) > scope.x - dome.out - STEP)
    || (ends[1] && ends[1].x - rampFor(sill - ends[1].y) < scope.x + dome.out + STEP));
  if (crowded) {
    sill = Math.min(...ends.filter(Boolean).map((b) => b.y));
    ends = [null, null];
    dome = footOf(sill);
  }
  const bottomAt = (x) => {
    let y = sill;
    const [l, r] = ends;
    if (l) {
      const run = rampFor(sill - l.y);
      y += (l.y - sill) * (1 - smootherstep(0, 1, clamp01((x - l.x) / run)));
    }
    if (r) {
      const run = rampFor(sill - r.y);
      y += (r.y - sill) * (1 - smootherstep(0, 1, clamp01((r.x - x) / run)));
    }
    return y;
  };

  const pts = [];
  const bend = (cx, cy, rx, ry, from) => {
    // A little squarer than a circle, the way a pressed window is.
    for (let i = 0; i <= 14; i += 1) {
      const a = from + (i / 14) * (Math.PI / 2);
      const c = Math.cos(a);
      const s = Math.sin(a);
      pts.push([
        cx + Math.sign(c) * Math.abs(c) ** 0.82 * rx,
        cy + Math.sign(s) * Math.abs(s) ** 0.82 * ry,
      ]);
    }
  };

  const foot = Math.min(corner, 96);
  const lowL = bottomAt(x0 + foot);
  const lowR = bottomAt(x1 - foot);
  bend(x0 + corner, topLeft + corner, corner, corner, Math.PI);
  for (let x = x0 + corner + STEP; x < x1 - corner; x += STEP) pts.push([x, topAt(x)]);
  bend(x1 - corner, topLeft + corner, corner, corner, -Math.PI / 2);
  bend(x1 - foot, lowR - foot, foot, foot, 0);

  /* Along the bottom, right to left, over the dome if there is one. */
  let domeR = -Infinity;
  let domeL = Infinity;
  const arc = [];
  if (dome) {
    const q = TIGHTEST;                       // the fillet at its foot
    const { drop, out } = dome;
    domeR = scope.x + out;
    domeL = scope.x - out;
    const lean = Math.atan2(-drop, out);      // from the dome's middle to the fillet's
    const roll = (i) => Math.PI / 2 + (i / 10) * (Math.PI / 2 + lean);
    // The fillet starts pointing straight down and rolls round to the dome.
    for (let i = 0; i <= 10; i += 1) {
      arc.push([domeR + Math.cos(roll(i)) * q, sill - q + Math.sin(roll(i)) * q]);
    }
    for (let i = 1; i < 40; i += 1) {
      const a = lean - (i / 40) * (Math.PI + 2 * lean);
      arc.push([scope.x + Math.cos(a) * scope.r, scope.y + Math.sin(a) * scope.r]);
    }
    for (let i = 10; i >= 0; i -= 1) {
      arc.push([domeL - Math.cos(roll(i)) * q, sill - q + Math.sin(roll(i)) * q]);
    }
  }
  let crossed = arc.length === 0;
  for (let x = x1 - foot - STEP; x > x0 + foot; x -= STEP) {
    if (x < domeR && x > domeL) {
      if (!crossed) pts.push(...arc);
      crossed = true;
      continue;
    }
    pts.push([x, bottomAt(x)]);
  }
  bend(x0 + foot, lowL - foot, foot, foot, Math.PI / 2);

  // Even spacing, then two light passes so no joint between curves shows.
  let line = resample(pts, STEP);
  for (let pass = 0; pass < 2; pass += 1) {
    const n = line.length;
    line = line.map(([x, y], i) => {
      const [ax, ay] = line[(i + n - 1) % n];
      const [bx, by] = line[(i + 1) % n];
      return [x * 0.5 + (ax + bx) * 0.25, y * 0.5 + (ay + by) * 0.25];
    });
  }
  return line;
}

/* Which way is out, at every point of a clockwise outline. */
export function outwards(line) {
  const n = line.length;
  return line.map((_, i) => {
    const [ax, ay] = line[(i + n - 1) % n];
    const [bx, by] = line[(i + 1) % n];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    return [(by - ay) / len, -(bx - ax) / len];
  });
}

/* ------------------------------------------------------------- the cracks */

/* Four blows, each a star of fractures that starts at the rim and runs in.
   Returned in the order they open, so damage is only a matter of how many of
   them to draw. Pixels again; `born` runs 0..4, one whole number a blow. */
export function fractures(rng, line, out, { w, h }) {
  const segments = [];
  const n = line.length;
  // Where along the edge, and how long. Corners first: that is where glass goes.
  const blows = [0.985, 0.34, 0.2, 0.62].map((t) => (t + randRange(rng, -0.025, 0.025) + 1) % 1);
  const size = Math.min(w, h);
  blows.forEach((t, blow) => {
    const i = Math.floor(t * n);
    const [sx, sy] = line[i];
    const inward = Math.atan2(-out[i][1], -out[i][0]);
    const arms = 5 + rng.randrange(3);
    const run = (x, y, angle, length, weight, born, depth) => {
      let left = length;
      let a = angle;
      while (left > 0) {
        const step = randRange(rng, 7, 17);
        a += randRange(rng, -0.2, 0.2) + (rng.random() < 0.12 ? randRange(rng, -0.5, 0.5) : 0);
        // Fractures bend back rather than cross what you are looking at.
        const cx = (x - w / 2) / (w / 2);
        const cy = (y - h / 2) / (h / 2);
        if (cx * cx + cy * cy < 0.3) return;
        const nx = x + Math.cos(a) * step;
        const ny = y + Math.sin(a) * step;
        const age = 1 - left / length;
        segments.push({ x, y, nx, ny, wide: weight * (1 - age * 0.75), born: born + age * 0.7 });
        if (depth < 2 && rng.random() < 0.2) {
          run(nx, ny, a + (rng.random() < 0.5 ? -1 : 1) * randRange(rng, 0.5, 1.15),
            left * randRange(rng, 0.25, 0.6), weight * 0.6, born + age * 0.7, depth + 1);
        }
        x = nx;
        y = ny;
        left -= step;
      }
    };
    for (let k = 0; k < arms; k += 1) {
      const fan = ((k + 0.5) / arms - 0.5) * 2.5;
      run(sx, sy, inward + fan + randRange(rng, -0.12, 0.12),
        size * randRange(rng, 0.1, 0.34) * (1 - Math.abs(fan) * 0.3), randRange(rng, 1.1, 1.9), blow, 0);
    }
  });
  return segments.sort((a, b) => a.born - b.born);
}

/* How far through the four blows this hull is: 0 sound, 4 about to go. */
export function crackLevel(hull) {
  const steps = [0.7, 0.5, 0.34, 0.2, 0.06];
  if (hull >= steps[0]) return 0;
  for (let i = 0; i < 4; i += 1) {
    if (hull >= steps[i + 1]) return i + 0.35 + 0.65 * ((steps[i] - hull) / (steps[i] - steps[i + 1]));
  }
  return 4;
}

/* --------------------------------------------------------------- the scene */

const _c = new THREE.Color();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

/* Everything on the window sits at one depth, the nearest there is. `order`
   splits hairs between the frame and what is screwed to it. */
function pinDepth(shader, order) {
  shader.vertexShader = shader.vertexShader.replace(
    "#include <project_vertex>",
    `#include <project_vertex>\n  gl_Position.z = -gl_Position.w * ${(0.998 + order * 0.0004).toFixed(5)};`,
  );
}

export class Canopy {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group();
    this.group.name = "cockpit";
    this.disposables = [];
    this.refTan = 1;
    this.level = 0;
    this.cut = "";

    this.uniforms = {
      uSea: { value: new THREE.Color(0, 0, 0) },
      uCabin: { value: 1 },
      uAlarm: { value: 0 },
      uAccent: { value: new THREE.Color(0x7ee0d0) },
      // x, y, radius in screen pixels from the middle, and strength.
      uSpill: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
    };

    this.steel = this._keep(new THREE.MeshStandardMaterial({ vertexColors: true, fog: false }));
    this._patchSteel(this.steel);
    this.frame = new THREE.Mesh(new THREE.BufferGeometry(), this.steel);
    this.frame.frustumCulled = false;
    this.frame.renderOrder = DRAW_FIRST;
    this.group.add(this.frame);

    this._buildBolts();
    this._buildLamps();
    this._buildCracks();
  }

  _keep(thing) {
    this.disposables.push(thing);
    return thing;
  }

  _patchSteel(material) {
    material.userData.shaderTag = "canopy";
    const uniforms = this.uniforms;
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      pinDepth(shader, 0);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>
          attribute vec4 aFinish;   // sea light, roughness, metal, wear
          attribute vec3 aPanel;    // where on the screen, and how far from the glass
          varying vec4 vFinish;
          varying vec3 vPanel;`)
        .replace("#include <begin_vertex>", `#include <begin_vertex>
          vFinish = aFinish;
          vPanel = aPanel;`);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>
          uniform vec3 uSea;
          uniform float uCabin;
          uniform float uAlarm;
          uniform vec3 uAccent;
          uniform vec4 uSpill[3];
          varying vec4 vFinish;
          varying vec3 vPanel;
          float panelHash(vec2 p) {
            vec3 q = fract(vec3(p.xyx) * 0.1031);
            q += dot(q, q.yzx + 33.33);
            return fract((q.x + q.y) * q.z);
          }
          float panelNoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(panelHash(i), panelHash(i + vec2(1.0, 0.0)), f.x),
              mix(panelHash(i + vec2(0.0, 1.0)), panelHash(i + vec2(1.0, 1.0)), f.x), f.y);
          }`)
        .replace("#include <color_fragment>", `#include <color_fragment>
          float mottle = panelNoise(vPanel.xy * 0.035) * 0.6 + panelNoise(vPanel.xy * 0.31) * 0.4;
          float scuff = panelNoise(vec2(vPanel.x * 0.05, vPanel.y * 0.9) + 40.0);
          diffuseColor.rgb *= 0.82 + mottle * 0.36;
          // Paint goes first where hands and hoses go: along the raised edge.
          float worn = vFinish.w * smoothstep(0.62, 0.8, scuff * 0.55 + mottle * 0.45)
            * (1.0 - smoothstep(13.0, 21.0, vPanel.z));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.46, 0.46), worn * 0.7);
          // One brass line, all the way round.
          float line = 1.0 - smoothstep(0.35, 1.0, abs(vPanel.z - 31.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.4, 0.29, 0.13), line * 0.8);`)
        .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
          roughnessFactor = clamp(vFinish.y + (mottle - 0.5) * 0.25 - worn * 0.15, 0.2, 1.0);`)
        .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>
          metalnessFactor = mix(vFinish.z, 0.55, worn);`)
        /* The lamps outside are half a metre from this and are meant for things
           forty metres off. Inside a hull they are mostly in somebody's way. */
        .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
          reflectedLight.directDiffuse *= 0.42;
          reflectedLight.directSpecular *= 0.16;`)
        .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
          totalEmissiveRadiance += uSea * vFinish.x * (0.3 + 0.7 * diffuseColor.rgb);
          // What the panel lights throw back off the paint: never quite nothing.
          totalEmissiveRadiance += diffuseColor.rgb * vec3(0.05, 0.056, 0.055) * uCabin;
          totalEmissiveRadiance += vec3(1.0, 0.07, 0.03) * uAlarm * (vFinish.x * 0.5 + 0.02);
          for (int i = 0; i < 3; i++) {
            float d = distance(vPanel.xy, uSpill[i].xy) / max(uSpill[i].z, 1.0);
            totalEmissiveRadiance += uAccent * diffuseColor.rgb * uSpill[i].w * exp(-d * d);
          }`);
    };
    material.customProgramCacheKey = () => "canopy";
  }

  _buildBolts() {
    const head = this._keep(new THREE.SphereGeometry(1, 9, 4, 0, TAU, 0, Math.PI / 2));
    head.rotateX(Math.PI / 2);
    head.scale(1, 1, 0.55);
    const material = this._keep(new THREE.MeshStandardMaterial({
      color: 0x51646b, roughness: 0.42, metalness: 0.45, fog: false,
    }));
    material.userData.shaderTag = "canopy-bolt";
    material.onBeforeCompile = (shader) => pinDepth(shader, 1);
    material.customProgramCacheKey = () => "canopy-bolt";
    this.bolts = new THREE.InstancedMesh(head, material, MAX_BOLTS);
    this.bolts.frustumCulled = false;
    this.bolts.renderOrder = DRAW_FIRST + 1;
    this.bolts.count = 0;
    this.group.add(this.bolts);
  }

  /* Two lamps by the gauges. They are the only piece of the HUD that is really
     in the boat, and the first thing you notice going wrong. */
  _buildLamps() {
    const disc = this._keep(new THREE.CircleGeometry(1, 20));
    const lamp = (hex) => {
      const material = this._keep(new THREE.MeshBasicMaterial({ color: hex, fog: false }));
      material.onBeforeCompile = (shader) => pinDepth(shader, 3);
      material.customProgramCacheKey = () => "canopy-lamp";
      const mesh = new THREE.Mesh(disc, material);
      mesh.frustumCulled = false;
      mesh.renderOrder = DRAW_FIRST + 2;
      this.group.add(mesh);
      return mesh;
    };
    this.hullLamp = lamp(0x6fe3a0);
    this.cellLamp = lamp(0x63b6ff);
  }

  _buildCracks() {
    this.crackMaterial = this._keep(new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false, depthTest: false, fog: false,
    }));
    this.cracks = new THREE.Mesh(new THREE.BufferGeometry(), this.crackMaterial);
    this.cracks.frustumCulled = false;
    this.cracks.renderOrder = 9;        // glass is seen over everything in the water
    this.cracks.visible = false;
    this.group.add(this.cracks);
  }

  /* Cut the window to this screen and these instruments. `blocks` is what
     hud.blocks() measured, in pixels; without it the window is plain. */
  layout(camera, w, h, blocks = null) {
    if (!camera || !camera.isPerspectiveCamera || !(w > 0) || !(h > 0)) return;
    const plan = { w, h, ...(blocks || {}) };
    const cut = JSON.stringify(plan);
    if (cut !== this.cut) {
      this.cut = cut;
      // The view it is cut for. fit() stretches it to any other.
      this.refTan = Math.tan((camera.fov * Math.PI) / 360);
      this.metres = (2 * GLASS_Z * this.refTan) / h;     // one pixel, at the glass
      this.plan = plan;
      const line = windowOutline(plan);
      const out = outwards(line);
      this._sweep(line, out);
      this._bolt(line, out);
      this._fracture(line, out);
      this._place(plan);
    }
    this.fit(camera);
  }

  /* A boost widens the view, and the window has to widen with it. The frame is
     drawn at one field of view and stretched to the others. */
  fit(camera) {
    const k = Math.tan((camera.fov * Math.PI) / 360) / Math.max(1e-6, this.refTan);
    this.group.scale.set(k, k, 1);
  }

  /* Screen pixels to camera space, `lift` metres proud of the glass. Anything
     nearer the eye has to be drawn in a little to land on the same pixel. */
  _at(px, py, lift, target) {
    const near = (GLASS_Z - lift) / GLASS_Z;
    return target.set(
      (px - this.plan.w / 2) * this.metres * near,
      -(py - this.plan.h / 2) * this.metres * near,
      -GLASS_Z + lift,
    );
  }

  _sweep(line, out) {
    const n = line.length;
    const { w, h } = this.plan;
    const rim = STRIPS.length * n * 2;
    const reachX = w * 0.35;
    const reachY = h * 0.35;
    const edge = [
      new THREE.Vector2(-reachX, -reachY), new THREE.Vector2(w + reachX, -reachY),
      new THREE.Vector2(w + reachX, h + reachY), new THREE.Vector2(-reachX, h + reachY),
    ];
    const hole = line.map(([x, y], i) => new THREE.Vector2(x + out[i][0] * RIM, y + out[i][1] * RIM));
    const skin = THREE.ShapeUtils.triangulateShape(edge, [hole]);
    const total = rim + edge.length + hole.length;

    const position = new Float32Array(total * 3);
    const normal = new Float32Array(total * 3);
    const colour = new Float32Array(total * 3);
    const finish = new Float32Array(total * 4);
    const panel = new Float32Array(total * 3);
    const index = [];
    let v = 0;
    const put = (px, py, lift, nx, ny, nz, strip, across) => {
      this._at(px, py, lift, _p).toArray(position, v * 3);
      normal[v * 3] = nx;
      normal[v * 3 + 1] = ny;
      normal[v * 3 + 2] = nz;
      _c.setHex(strip.colour).toArray(colour, v * 3);
      finish.set([strip.sea, strip.rough, strip.metal, strip.worn], v * 4);
      panel.set([px - w / 2, h / 2 - py, across], v * 3);
      v += 1;
    };

    for (const strip of STRIPS) {
      const base = v;
      const wide = (strip.b[0] - strip.a[0]) * 1.12;      // pixels to millimetres
      const rise = strip.b[1] - strip.a[1];
      const len = Math.hypot(wide, rise);
      for (let i = 0; i < n; i += 1) {
        const [ox, oy] = out[i];
        const nx = (-rise / len) * ox;
        const ny = (rise / len) * oy;                     // screen y runs down
        for (const end of [strip.a, strip.b]) {
          put(line[i][0] + ox * end[0], line[i][1] + oy * end[0], end[1] / 1000, nx, ny, wide / len, strip, end[0]);
        }
      }
      for (let i = 0; i < n; i += 1) {
        const a = base + i * 2;
        const b = base + ((i + 1) % n) * 2;
        index.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const flat = STRIPS[STRIPS.length - 1];
    const base = v;
    for (const p of [...edge, ...hole]) put(p.x, p.y, flat.b[1] / 1000, 0, 0, 1, flat, RIM);
    /* Earcut has its own idea of which way round a triangle goes. */
    const [ia, ib, ic] = skin.length ? skin[0].map((i) => (base + i) * 3) : [0, 0, 0];
    const turn = (position[ib] - position[ia]) * (position[ic + 1] - position[ia + 1])
      - (position[ib + 1] - position[ia + 1]) * (position[ic] - position[ia]);
    for (const [a, b, c] of skin) {
      if (turn > 0) index.push(base + a, base + b, base + c);
      else index.push(base + a, base + c, base + b);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(position, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(colour, 3));
    geo.setAttribute("aFinish", new THREE.BufferAttribute(finish, 4));
    geo.setAttribute("aPanel", new THREE.BufferAttribute(panel, 3));
    geo.setIndex(index);
    this.frame.geometry.dispose();
    this.frame.geometry = geo;
  }

  _bolt(line, out) {
    const every = Math.max(1, Math.round(BOLT_EVERY / STEP));
    const r = 4.6 * this.metres;
    _q.identity();
    let k = 0;
    const under = this.plan.keep || [];
    for (let i = 0; i < line.length && k < MAX_BOLTS; i += every) {
      if (line.length - i < every * 0.6) break;
      const x = line[i][0] + out[i][0] * BOLT_AT;
      const y = line[i][1] + out[i][1] * BOLT_AT;
      // No bolt half behind a gauge.
      if (under.some((b) => x > b.x0 - 9 && x < b.x1 + 9 && y > b.y0 - 9 && y < b.y1 + 9)) continue;
      this._at(x, y, 0.0095, _p);
      _m.compose(_p, _q, _s.set(r, r, r));
      this.bolts.setMatrixAt(k, _m);
      k += 1;
    }
    this.bolts.count = k;
    this.bolts.instanceMatrix.needsUpdate = true;
  }

  _fracture(line, out) {
    const segments = fractures(makeRng(this.game.seed || 1, "glass"), line, out, this.plan);
    // A bright edge and a dark one beside it: a crack is a step in the glass,
    // and one line alone reads as a hair.
    const position = new Float32Array(segments.length * 8 * 3);
    const colour = new Float32Array(segments.length * 8 * 4);
    const index = [];
    let v = 0;
    for (const s of segments) {
      const len = Math.hypot(s.nx - s.x, s.ny - s.y) || 1;
      const ox = -(s.ny - s.y) / len;
      const oy = (s.nx - s.x) / len;
      for (const [shift, wide, tone, alpha] of [[0, s.wide * 0.5, 1, 0.62], [s.wide * 0.9, s.wide * 0.6, 0, 0.42]]) {
        const base = v;
        for (const [x, y] of [[s.x, s.y], [s.nx, s.ny]]) {
          for (const e of [-0.5, 0.5]) {
            const k = shift + e * wide;
            this._at(x + ox * k, y + oy * k, 0, _p).toArray(position, v * 3);
            colour.set([tone, tone, tone, alpha], v * 4);
            v += 1;
          }
        }
        index.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(position, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(colour, 4));
    geo.setIndex(index);
    this.crackBorn = segments.map((s) => s.born);
    this.cracks.geometry.dispose();
    this.cracks.geometry = geo;
    this.crackMaterial.side = THREE.DoubleSide;
    this._open(this.level);
  }

  _place(plan) {
    const { w, h, left, scope, right, lamps } = plan;
    const r = 4.2 * this.metres;
    for (const [i, lamp] of [this.hullLamp, this.cellLamp].entries()) {
      const at = lamps && lamps[i];
      lamp.visible = !!at;
      if (!at) continue;
      this._at(at.x, at.y, 0.006, lamp.position);
      lamp.scale.set(r, r, 1);
    }
    const spill = this.uniforms.uSpill.value;
    const light = (at, x, y, size, strength) => at.set(x - w / 2, h / 2 - y, size, strength);
    light(spill[0], scope ? scope.x : 0, scope ? scope.y : 0, scope ? scope.r * 1.7 : 1, scope ? 0.85 : 0);
    light(spill[1], left ? left.x * 0.5 : 0, left ? h - 40 : 0, 210, left ? 0.4 : 0);
    light(spill[2], right ? (right.x + w) / 2 : 0, right ? h - 40 : 0, 190, right ? 0.4 : 0);
  }

  _open(level) {
    this.level = level;
    let n = 0;
    const born = this.crackBorn || [];
    while (n < born.length && born[n] < level) n += 1;
    this.cracks.visible = n > 0;
    this.cracks.geometry.setDrawRange(0, n * 12);
  }

  /* `hull`, `alarm` and `cabin` 0..1; `sea` is the colour of the water outside. */
  update(dt, { hull, alarm, cabin = 1, sea, accent }) {
    const u = this.uniforms;
    u.uCabin.value = cabin;
    if (sea) u.uSea.value.copy(sea);
    if (accent) u.uAccent.value.lerp(accent, clamp01(dt * 2));
    u.uAlarm.value = alarm;
    const level = crackLevel(hull);
    // Cracks run at once and are only ever ground out at the Hull, a bit at a time.
    if (level > this.level + 0.02 || level < this.level - 0.15 || (level === 0 && this.level > 0)) this._open(level);
    if (this.cracks.visible) {
      // Lit by the sea; in the deep there is only what spills off the panel.
      this.crackMaterial.color.copy(u.uSea.value).multiplyScalar(2.2).addScalar(0.05);
    }
  }

  dispose() {
    this.frame.geometry.dispose();
    this.cracks.geometry.dispose();
    this.bolts.dispose();
    for (const thing of this.disposables) thing.dispose();
    this.disposables.length = 0;
    if (this.group.parent) this.group.parent.remove(this.group);
  }
}
