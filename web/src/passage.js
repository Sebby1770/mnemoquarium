/* What is behind the door.
 *
 * A row of the same door, standing open one behind another in the dark, with a
 * word hanging in each. You are carried down it and the words come aboard in
 * the order you first said them, and at the end of it the whole thing is there
 * at once, written out in front of you.
 *
 * It is a scene of its own, drawn in place of the sea while it lasts, and it
 * steers itself. Anyone who has asked their computer for less motion is not
 * carried anywhere: the words come to them. */

import * as THREE from "three";

import { DOOR, frameGeometry } from "./door.js";
import { Lettering } from "./lettering.js";
import { clamp, clamp01, lerp, makeRng, smootherstep, smoothstep } from "./util.js";
import { joinParts, wrapPhrase } from "./words.js";

const SPACING = 30;
const SPEED = 9.5;
const LEAD = 40;                 // metres before the first door
const HOLD = 4.6;                // seconds the whole phrase is left to be read
const STILL_BEAT = 2.7;          // seconds a word gets with motion turned down

const FRAME_VERT = /* glsl */ `
  attribute float aGlow;
  varying float vGlow;
  varying float vDist;
  void main() {
    vGlow = aGlow;
    vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
    vDist = length(mv.xyz);
    gl_Position = projectionMatrix * mv;
  }`;
const FRAME_FRAG = /* glsl */ `
  uniform vec3 uWarm;
  uniform float uRise;
  varying float vGlow;
  varying float vDist;
  void main() {
    float near = exp(-vDist * 0.021);
    vec3 c = mix(vec3(0.006, 0.012, 0.018), uWarm, vGlow * (0.34 + uRise * 0.5)) * near;
    gl_FragColor = vec4(c, 1.0);
  }`;

/* It dips while there is something to read in front of it. */
const LIGHT_FRAG = /* glsl */ `
  uniform vec3 uWarm;
  uniform float uRise;
  uniform float uHush;
  varying vec2 vUv;
  void main() {
    float d = length((vUv - 0.5) * vec2(2.0, 2.0));
    float wide = exp(-d * d * 5.0) * (0.24 + uRise * 0.8);
    float core = exp(-d * d * 60.0) * (1.0 - uRise) * 1.4;
    vec3 c = uWarm * (wide * (1.0 - uHush * 0.78) + core * (1.0 - uHush * 0.86));
    gl_FragColor = vec4(c, 1.0);
  }`;
const LIGHT_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

/* Dust in the light, so there is something to be moving past. */
const MOTES = 420;
const MOTE_VERT = /* glsl */ `
  attribute float aSeed;
  uniform float uTime;
  uniform float uPixel;
  varying float vLit;
  void main() {
    vec3 p = position + vec3(sin(uTime * 0.21 + aSeed * 60.0), sin(uTime * 0.17 + aSeed * 90.0), 0.0) * 0.8;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float dist = length(mv.xyz);
    vLit = smoothstep(1.0, 7.0, dist) * exp(-dist * 0.02) * (0.4 + 0.6 * fract(aSeed * 13.7));
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(uPixel * 0.05 / max(dist, 0.5), 1.2, 9.0);
  }`;
const MOTE_FRAG = /* glsl */ `
  uniform vec3 uWarm;
  varying float vLit;
  void main() {
    gl_FragColor = vec4(uWarm * vLit * 0.34 * smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5)), 1.0);
  }`;

export class Passage {
  constructor(game, onArrive) {
    this.game = game;
    this.onArrive = onArrive;
    this.active = false;
    this.scene = null;
    this.camera = new THREE.PerspectiveCamera(66, 1, 0.1, 900);
    this.veil = document.createElement("div");
    this.veil.id = "veil";
    this.skipBtn = document.createElement("button");
    this.skipBtn.type = "button";
    this.skipBtn.id = "btn-skip";
    this.skipBtn.textContent = "skip";
    this.skipBtn.hidden = true;
    this.skipBtn.addEventListener("click", () => this.skip());
    this.onKey = (e) => {
      if (!this.active || this.landed || e.repeat) return;
      if (e.code === "Escape" || e.code === "Enter" || e.code === "Space") {
        e.preventDefault();
        this.skip();
      }
    };
    window.addEventListener("keydown", this.onKey);
    document.body.append(this.veil, this.skipBtn);
  }

  begin(parts, words) {
    const game = this.game;
    this.active = true;
    this.landed = false;
    this.time = 0;
    this.still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

    // The lost words, in the order they were said, each with its own colour.
    this.beats = words.map((w) => ({ text: w.word, hue: w.hue, note: w.index, said: false }));

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x010204);
    this.scene = scene;
    this.warm = { value: new THREE.Color(0xffc98a) };
    this.rise = { value: 0 };
    this.hush = { value: 0 };
    const rng = makeRng(game.seed, "passage");
    const n = this.beats.length;
    this.length = LEAD + n * SPACING;

    const geo = frameGeometry();
    const p = geo.attributes.position;
    const glow = new Float32Array(p.count);
    for (let i = 0; i < p.count; i += 1) {
      // Only the faces that look into the opening catch the light.
      const inside = Math.abs(p.getX(i)) <= DOOR.wide / 2 + 0.01 && p.getY(i) <= DOOR.tall + 0.01;
      glow[i] = inside ? 1 : 0.05;
    }
    geo.setAttribute("aGlow", new THREE.BufferAttribute(glow, 1));
    this.frames = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({
      vertexShader: FRAME_VERT, fragmentShader: FRAME_FRAG, uniforms: { uWarm: this.warm, uRise: this.rise }, fog: false,
    }), n + 1);
    this.frames.frustumCulled = false;
    const m = new THREE.Matrix4();
    for (let i = 0; i <= n; i += 1) {
      this.frames.setMatrixAt(i, m.makeTranslation(0, -DOOR.tall * 0.46, -(LEAD + i * SPACING)));
    }
    scene.add(this.frames);

    this.light = new THREE.Mesh(new THREE.PlaneGeometry(340, 220), new THREE.ShaderMaterial({
      vertexShader: LIGHT_VERT, fragmentShader: LIGHT_FRAG, uniforms: { uWarm: this.warm, uRise: this.rise, uHush: this.hush },
      depthWrite: false, fog: false,
    }));
    this.light.position.set(0, 0, -(this.length + 190));
    this.light.renderOrder = -1;
    scene.add(this.light);

    const dust = new Float32Array(MOTES * 3);
    const seeds = new Float32Array(MOTES);
    for (let i = 0; i < MOTES; i += 1) {
      dust[i * 3] = (rng.random() - 0.5) * 22;
      dust[i * 3 + 1] = (rng.random() - 0.5) * 16;
      dust[i * 3 + 2] = -rng.random() * (this.length + 60);
      seeds[i] = rng.random();
    }
    const air = new THREE.BufferGeometry();
    air.setAttribute("position", new THREE.BufferAttribute(dust, 3));
    air.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
    this.motes = new THREE.Points(air, new THREE.ShaderMaterial({
      vertexShader: MOTE_VERT, fragmentShader: MOTE_FRAG,
      uniforms: { uWarm: this.warm, uTime: { value: 0 }, uPixel: { value: 800 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }));
    this.motes.frustumCulled = false;
    scene.add(this.motes);

    this.beats.forEach((beat, i) => {
      beat.z = this.still ? -15 : -(LEAD + i * SPACING);
      beat.at = this.still ? 0.8 + i * STILL_BEAT : (LEAD + i * SPACING - 25) / SPEED;
      beat.gone = this.still ? beat.at + STILL_BEAT * 0.72 : (LEAD + i * SPACING - 9) / SPEED;
      beat.ink = new Lettering(1000);
      beat.ink.write(beat.text, rng, { tall: 2.7, widest: 7, cloud: 3.4 });
      beat.ink.hue(beat.hue, 0.72);
      beat.ink.object.position.set(0, 0, beat.z);
      scene.add(beat.ink.object);
    });

    const phrase = joinParts(parts);
    const lines = wrapPhrase(phrase);
    this.whole = new Lettering(clamp(phrase.length * 210, 3200, 16000));
    this.whole.write(lines, rng, { tall: Math.min(2.6, 9.5 / lines.length), widest: 19, cloud: 9 });
    this.whole.uniforms.uColor.value.set(0xffecd6);
    this.whole.uniforms.uGrain.value = 0.06;
    this.end_z = this.still ? 0 : -(this.length + 4);
    this.whole.object.position.set(0, 0, this.end_z - 21);
    scene.add(this.whole.object);
    this.finale = this.still ? 0.8 + n * STILL_BEAT : (this.length + 4) / SPEED;

    this.skipBtn.hidden = false;
    this.resize();
    if (game.audio) game.audio.sfx("found", { note: 0, last: true });
  }

  /* Straight to the last page. */
  skip() {
    if (this.active && !this.landed && this.time > 0.6 && this.time < this.finale) this.time = this.finale;
  }

  resize() {
    if (!this.active) return;
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    this.camera.aspect = w / h;
    // On a tall phone, step back until a line of words fits across it.
    this.camera.fov = w >= h ? 66 : Math.min(104, (Math.atan(Math.tan((66 * Math.PI) / 360) * 1.35 * (h / w)) * 360) / Math.PI);
    this.camera.updateProjectionMatrix();
    const high = this.game.renderer.domElement.height;
    for (const ink of [...this.beats.map((b) => b.ink), this.whole]) ink.fit(this.camera, high);
    this.motes.material.uniforms.uPixel.value = this.whole.uniforms.uPixel.value;
  }

  update(dt) {
    this.time += dt;
    const t = this.time;
    const travel = this.still ? 0 : Math.min(this.finale, t) * SPEED;
    // Ease into the last stretch rather than stopping dead.
    const slow = this.still ? 0 : smoothstep(this.finale - 1.4, this.finale + 0.6, t);
    this.camera.position.set(Math.sin(t * 0.37) * 0.35, Math.sin(t * 0.51) * 0.28, lerp(-travel, this.end_z, slow));
    this.camera.rotation.set(Math.sin(t * 0.43) * 0.012, Math.sin(t * 0.29) * 0.02, Math.sin(t * 0.33) * 0.012);

    this.motes.material.uniforms.uTime.value = t;
    let hush = 0;
    for (const beat of this.beats) {
      const u = beat.ink.uniforms;
      const lead = this.still ? 1.1 : 2;
      u.uTime.value = t;
      u.uForm.value = smootherstep(beat.at - lead * 0.6, beat.at + lead * 0.5, t);
      u.uLeave.value = clamp01((t - beat.gone) / 1.1);
      // It comes to you, wherever you have got to.
      u.uTo.value.set(this.camera.position.x, this.camera.position.y - 0.6, this.camera.position.z - beat.z - 1);
      u.uGain.value = 1.5 * smoothstep(beat.at - lead * 1.6, beat.at - lead * 0.4, t) * (t > this.finale + 1 ? 0 : 1);
      beat.ink.object.visible = u.uGain.value > 0.004 && u.uLeave.value < 1;
      hush = Math.max(hush, u.uForm.value * (1 - u.uLeave.value));
      if (!beat.said && t >= beat.at && t < this.finale) {
        beat.said = true;
        if (this.game.audio) this.game.audio.sfx("word", { note: beat.note, gain: 1.1 });
      }
    }

    const last = t - this.finale;
    this.rise.value = smoothstep(-2.5, 3.5, last);
    const w = this.whole.uniforms;
    w.uTime.value = t;
    w.uForm.value = smootherstep(-0.2, 2.4, last);
    w.uGain.value = 2.3 * smoothstep(-1.4, 0.6, last);
    this.hush.value = Math.max(hush, smoothstep(0.4, 2.6, last));
    this.whole.object.visible = w.uGain.value > 0.004;
    if (last > 0 && !this.chimed) {
      this.chimed = true;
      if (this.game.audio) this.game.audio.sfx("found", { note: 2, last: true });
    }

    // In through a flash of the doorway's own light.
    this.veil.style.opacity = String(1 - smoothstep(0.1, 1.5, t));
    if (last > HOLD && !this.landed) {
      this.landed = true;
      this.skipBtn.hidden = true;
      this.onArrive();
    }
  }

  end() {
    if (!this.active) return;
    this.active = false;
    this.chimed = false;
    this.skipBtn.hidden = true;
    this.veil.style.opacity = "0";
    for (const beat of this.beats) beat.ink.dispose();
    this.whole.dispose();
    for (const mesh of [this.frames, this.light, this.motes]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.frames.dispose();
    this.scene = null;
    this.beats = [];
  }

  dispose() {
    this.end();
    window.removeEventListener("keydown", this.onKey);
    this.veil.remove();
    this.skipBtn.remove();
  }
}
