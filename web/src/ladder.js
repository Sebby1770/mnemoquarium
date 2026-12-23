/* The depth ladder: the whole water column down one edge of the window.
 *
 * The number says how deep you are. This says what that means — which band you
 * are in, how far the casing will take you, where the floor is, and how much
 * of the sea is still underneath. The words you have not found yet are marked
 * on it at the depth they are waiting. */

import { ZONES } from "./config.js";
import { clamp01 } from "./util.js";

const BOTTOM = ZONES[ZONES.length - 1].bottom;

/* Depth to a place on the ladder, 0 at the surface to 1 at the bottom of the
   world. The first bands are thin and the last is enormous, so the scale is
   bent until each of them is something you can see. */
export function ladderAt(depth) {
  return clamp01(depth / BOTTOM) ** 0.62;
}

const pct = (depth) => `${(ladderAt(depth) * 100).toFixed(2)}%`;

export class Ladder {
  constructor(root) {
    this.root = root;
    this.last = {};
    this.marks = new Map();
    const span = (name) => {
      const node = document.createElement("i");
      node.className = name;
      root.appendChild(node);
      return node;
    };
    root.replaceChildren();
    for (const zone of ZONES) {
      const band = span("lad-band");
      band.dataset.zone = zone.id;
      band.style.top = pct(zone.top);
      band.style.height = `${((ladderAt(zone.bottom) - ladderAt(zone.top)) * 100).toFixed(2)}%`;
    }
    this.limit = span("lad-limit");
    this.floor = span("lad-floor");
    this.deepest = span("lad-deepest");
    this.boat = span("lad-boat");
  }

  /* `echoes`: [{ id, depth, hue, found, glyph }], or nothing. */
  update({ depth, rating, floor, deepest, echoes }) {
    this._move(this.boat, "boat", depth);
    this._move(this.limit, "limit", rating);
    this._move(this.floor, "floor", floor);
    this._move(this.deepest, "deepest", deepest);
    for (const echo of echoes || []) this._mark(echo);
  }

  _move(node, key, depth) {
    // Half a pixel on a ladder this long is a couple of metres.
    const at = Math.round(ladderAt(depth || 0) * 1000) / 10;
    if (this.last[key] === at) return;
    this.last[key] = at;
    node.style.top = `${at}%`;
  }

  _mark({ id, depth, hue, found, glyph }) {
    let mark = this.marks.get(id);
    if (!mark) {
      mark = document.createElement("i");
      mark.className = "lad-echo";
      mark.style.top = pct(depth);
      mark.style.setProperty("--hue", hue);
      this.root.appendChild(mark);
      this.marks.set(id, mark);
    }
    const state = found ? "found" : "lost";
    if (mark.dataset.state !== state) {
      mark.dataset.state = state;
      mark.textContent = found ? glyph || "" : "";
    }
  }
}
