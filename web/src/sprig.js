/* Building plants, and other small things that carry their own light.
 *
 * geo.js merges bodies that are lit from outside. Anything in the garden also
 * has to tell its shader three things at every vertex: how much light that
 * point gives off, how far it leans in the current, and how it hides. `part`
 * paints them on, `mergeParts` welds the pieces into one indexed geometry with
 * all of it still attached. */

import * as THREE from "three";

import { clamp01 } from "./util.js";

const _low = new THREE.Color();
const _high = new THREE.Color();
const _mix = new THREE.Color();
const _side = new THREE.Vector3();

function read(value, i, x, y, z) {
  if (typeof value === "function") return value(x, y, z);
  if (Array.isArray(value)) return value[i];
  return value;
}

/* Tag one piece. `low` and `high` are the pigment at the root and at the top;
   glow, bend and shy are each a number, a function of (x, y, z), or an array
   with one entry per vertex. */
export function part(geo, { low, high = low, glow = 0, bend = 0, shy = 0 }) {
  const pos = geo.attributes.position;
  const n = pos.count;
  const colours = new Float32Array(n * 3);
  const tags = new Float32Array(n * 3);
  _low.setHex(low);
  _high.setHex(high);
  for (let i = 0; i < n; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    _mix.lerpColors(_low, _high, clamp01(y));
    colours[i * 3] = _mix.r;
    colours[i * 3 + 1] = _mix.g;
    colours[i * 3 + 2] = _mix.b;
    tags[i * 3] = read(glow, i, x, y, z);
    tags[i * 3 + 1] = read(bend, i, x, y, z);
    tags[i * 3 + 2] = read(shy, i, x, y, z);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  geo.setAttribute("aPart", new THREE.BufferAttribute(tags, 3));
  return geo;
}

/* Weld tagged parts into one indexed geometry, and give the parts back. */
export function mergeParts(parts) {
  let verts = 0;
  let faces = 0;
  for (const g of parts) {
    verts += g.attributes.position.count;
    faces += g.index ? g.index.count : g.attributes.position.count;
  }
  const names = ["position", "normal", "color", "aPart"];
  const arrays = {};
  for (const name of names) arrays[name] = new Float32Array(verts * 3);
  const index = verts > 65535 ? new Uint32Array(faces) : new Uint16Array(faces);

  let v = 0;
  let f = 0;
  for (const g of parts) {
    if (!g.attributes.normal) g.computeVertexNormals();
    const count = g.attributes.position.count;
    for (const name of names) arrays[name].set(g.attributes[name].array.subarray(0, count * 3), v * 3);
    if (g.index) {
      for (let i = 0; i < g.index.count; i += 1) index[f + i] = g.index.getX(i) + v;
      f += g.index.count;
    } else {
      for (let i = 0; i < count; i += 1) index[f + i] = v + i;
      f += count;
    }
    v += count;
    g.dispose();
  }

  const out = new THREE.BufferGeometry();
  for (const name of names) out.setAttribute(name, new THREE.BufferAttribute(arrays[name], 3));
  out.setIndex(new THREE.BufferAttribute(index, 1));
  out.computeBoundingSphere();
  return out;
}

/* A flat blade along a line of points, `wide` at the root and `tip` at the
   end, turned to face `yaw`. Its normals lean upward: grass shaded by its true
   face is black from one side and white from the other. */
export function ribbon(points, wide, tip, yaw = 0) {
  const n = points.length;
  const verts = new Float32Array(n * 2 * 3);
  const normals = new Float32Array(n * 2 * 3);
  const index = [];
  _side.set(Math.cos(yaw), 0, Math.sin(yaw));
  for (let i = 0; i < n; i += 1) {
    const t = n > 1 ? i / (n - 1) : 0;
    const w = (wide + (tip - wide) * t) * 0.5;
    for (let s = 0; s < 2; s += 1) {
      const k = (i * 2 + s) * 3;
      const dir = s ? 1 : -1;
      verts[k] = points[i].x + _side.x * w * dir;
      verts[k + 1] = points[i].y;
      verts[k + 2] = points[i].z + _side.z * w * dir;
      normals[k] = -_side.z * 0.45;
      normals[k + 1] = 0.89;
      normals[k + 2] = _side.x * 0.45;
    }
    if (i > 0) {
      const a = (i - 1) * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(verts, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geo.setIndex(index);
  return geo;
}
