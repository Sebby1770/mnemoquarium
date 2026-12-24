/* Words written in points of light.
 *
 * A word is drawn once on a small canvas, a thousand of its inked pixels are
 * picked at random, and each becomes a spark with two places to be: somewhere
 * in a slow loose cloud, and on the letter. `form` slides it between them. One
 * THREE.Points and one draw call for each word, however long it is. */

import * as THREE from "three";

import { TAU } from "./util.js";

const FACE = 'ui-rounded, "Avenir Next", "Segoe UI", system-ui, sans-serif';
const LINE = 118;
const WIDEST = 4000;             // pixels: any wider and a phone will not give us the canvas

let scratch = null;

/* `count` places on the ink of some lines of text, in units of the line height,
   centred on 0,0 with y up. Any script the browser has a font for will do. */
export function letterPoints(lines, count, rng) {
  scratch = scratch || document.createElement("canvas");
  const c = scratch.getContext("2d", { willReadFrequently: true });
  c.font = `600 96px ${FACE}`;
  const full = Math.max(...lines.map((l) => c.measureText(l).width), 40);
  // Somebody will type one word two hundred letters long.
  const squeeze = Math.min(1, WIDEST / full);
  const wide = full * squeeze;
  scratch.width = Math.ceil(wide) + 24;
  scratch.height = lines.length * LINE + 24;
  c.font = `600 ${(96 * squeeze).toFixed(1)}px ${FACE}`;      // resizing a canvas forgets everything
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillStyle = "#fff";
  lines.forEach((l, i) => c.fillText(l, scratch.width / 2, 12 + (i + 0.5) * LINE));
  const { data } = c.getImageData(0, 0, scratch.width, scratch.height);
  const ink = [];
  for (let y = 0; y < scratch.height; y += 2) {
    for (let x = 0; x < scratch.width; x += 2) {
      if (data[(y * scratch.width + x) * 4 + 3] > 120) ink.push(x, y);
    }
  }
  const out = new Float32Array(count * 2);
  const n = ink.length / 2;
  for (let i = 0; i < count; i += 1) {
    const k = n ? rng.randrange(n) * 2 : 0;
    out[i * 2] = n ? (ink[k] + rng.random() * 2 - scratch.width / 2) / LINE : 0;
    out[i * 2 + 1] = n ? (scratch.height / 2 - ink[k + 1] - rng.random() * 2) / LINE : 0;
  }
  return { points: out, width: wide / LINE, height: lines.length };
}

const VERT = /* glsl */ `
  attribute vec3 aLoose;
  attribute vec2 aInk;
  attribute float aSeed;
  uniform float uTime;
  uniform float uForm;
  uniform float uLeave;
  uniform float uScale;
  uniform float uCloud;
  uniform float uPixel;
  uniform float uGrain;
  uniform float uGain;
  uniform vec3 uTo;
  uniform vec3 uAbsorb;
  uniform float uThin;
  uniform vec3 uColor;
  varying vec3 vColor;

  void main() {
    // Loose: a slow turning cloud, every spark on its own small orbit.
    float t = uTime * (0.16 + aSeed * 0.2);
    float s = sin(t);
    float c = cos(t);
    vec3 loose = vec3(aLoose.x * c - aLoose.z * s, aLoose.y, aLoose.x * s + aLoose.z * c) * uCloud;
    loose += vec3(sin(uTime * 0.7 + aSeed * 40.0), sin(uTime * 0.53 + aSeed * 71.0), cos(uTime * 0.61 + aSeed * 23.0)) * 0.22;

    // Written: on the letter, never quite holding still.
    vec3 ink = vec3(aInk * uScale, sin(uTime * 0.9 + aSeed * 50.0) * 0.05);
    ink.xy += vec2(sin(uTime * 1.3 + aSeed * 90.0), cos(uTime * 1.1 + aSeed * 61.0)) * 0.014 * uScale;

    // They do not all arrive together.
    float k = clamp(uForm * 1.7 - aSeed * 0.7, 0.0, 1.0);
    k = k * k * (3.0 - 2.0 * k);
    vec3 p = mix(loose, ink, k);

    // And they leave in a stream, for wherever uTo is.
    float gone = clamp(uLeave * 1.8 - fract(aSeed * 7.7) * 0.8, 0.0, 1.0);
    p = mix(p, uTo, gone * gone);

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float dist = length(mv.xyz);
    float twinkle = 0.55 + 0.45 * sin(uTime * (1.0 + aSeed * 2.6) + aSeed * 300.0);
    float lit = mix(0.42 + twinkle * 0.5, 0.95 + twinkle * 0.35, k) * (1.0 - gone * gone * gone);
    vColor = uColor * lit * uGain * exp(-uAbsorb * dist * uThin);

    gl_Position = projectionMatrix * mv;
    float size = uPixel * uGrain * (0.7 + aSeed * 0.6) / max(dist, 0.5);
    gl_PointSize = lit * uGain > 0.003 ? clamp(size, 1.4, 22.0) : 0.0;
  }`;

const FRAG = /* glsl */ `
  varying vec3 vColor;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    gl_FragColor = vec4(vColor * smoothstep(0.5, 0.08, d), 1.0);
  }`;

export class Lettering {
  /* `absorb` is the water's absorption uniform, or nothing in a dry place. */
  constructor(count, absorb) {
    this.count = count;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geo.setAttribute("aLoose", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geo.setAttribute("aInk", new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(new Float32Array(count), 1));
    this.geometry = geo;
    this.uniforms = {
      uTime: { value: 0 },
      uForm: { value: 0 },
      uLeave: { value: 0 },
      uScale: { value: 1 },
      uCloud: { value: 4 },
      uPixel: { value: 800 },
      uGrain: { value: 0.092 },
      uGain: { value: 0 },
      uTo: { value: new THREE.Vector3() },
      uAbsorb: absorb || { value: new THREE.Vector3() },
      uThin: { value: 1 },
      uColor: { value: new THREE.Color(1, 1, 1) },
    };
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    this.object = new THREE.Points(geo, this.material);
    this.object.frustumCulled = false;
    this.object.renderOrder = 4;
    this.object.visible = false;
    this.text = "";
  }

  /* Give it something to say. `tall` is the height of a line in metres, and
     `widest` the most room a line may take. */
  write(lines, rng, { tall = 3, widest = 16, cloud = 4 } = {}) {
    const text = [].concat(lines);
    this.text = text.join("\n");
    const { points, width, height } = letterPoints(text, this.count, rng);
    const loose = this.geometry.attributes.aLoose;
    const ink = this.geometry.attributes.aInk;
    const seed = this.geometry.attributes.aSeed;
    ink.array.set(points);
    for (let i = 0; i < this.count; i += 1) {
      // Thick in the middle and thinning out, taller than it is wide.
      const r = rng.random() ** 0.6;
      const a = rng.random() * TAU;
      const u = rng.random() * 2 - 1;
      const flat = Math.sqrt(1 - u * u);
      loose.setXYZ(i, Math.cos(a) * flat * r, u * r * 1.25, Math.sin(a) * flat * r);
      seed.setX(i, rng.random());
    }
    for (const attribute of [loose, ink, seed]) attribute.needsUpdate = true;
    this.uniforms.uScale.value = Math.min(tall, widest / Math.max(0.5, width));
    this.uniforms.uCloud.value = cloud;
    this.uniforms.uForm.value = 0;
    this.uniforms.uLeave.value = 0;
    this.width = width * this.uniforms.uScale.value;
    this.height = height * this.uniforms.uScale.value;
  }

  hue(degrees, light = 0.7) {
    this.uniforms.uColor.value.setHSL((((degrees % 360) + 360) % 360) / 360, 0.85, light);
  }

  /* Pixels a metre covers at one metre away. */
  fit(camera, pixelsHigh) {
    this.uniforms.uPixel.value = pixelsHigh / (2 * Math.tan((camera.fov * Math.PI) / 360));
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
    if (this.object.parent) this.object.parent.remove(this.object);
  }
}
