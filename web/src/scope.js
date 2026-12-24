/* The sonar scope, in the dome at the middle of the console.
 *
 * It is a memory, not a camera. A ping goes out at the speed the front crosses
 * the sea floor, and the ground is written onto the glass as it is touched:
 * bright where it stands as high as you do, dim where it falls away. Then it
 * fades. What it shows is where things were when you last asked.
 *
 * The exception is the rim. The hydrophones are always on, and anything that
 * hunts makes a noise, so a hunter lights the edge on the side it is coming
 * from — a direction, and not how far.
 *
 * Forward is up. Drawn on a 2D canvas a dozen times a second; it costs less
 * than one school of fish. */

import { TAU, clamp, clamp01, smoothstep } from "./util.js";

const SPOKES = 60;
const RINGS = 17;
const RELIEF = 26;             // seconds before the ground is forgotten
const FRONT = 150;             // metres a second: the front water.js paints
const RATE = 1 / 15;
const EARSHOT = 150;
const LEVEL = 9;               // metres: closer to your own depth than this is a wall
const PASSIVE = 140;           // what the dial covers before the first ping

const AMBER = "255, 196, 107";
const RED = "255, 106, 92";
const VIOLET = "200, 150, 255";
const CYAN = "127, 227, 255";

/* How far out on the dial a thing `d` metres away is drawn, 0 to 1. The near
   water gets most of the glass, because that is where you run into things. */
export function dialAt(d, range) {
  return clamp01(d / Math.max(1, range)) ** 0.58;
}

/* And back again: the distance a ring of the dial stands for. */
export function rangeAt(t, range) {
  return clamp01(t) ** (1 / 0.58) * range;
}

/* How strongly the ground at a point shows, -1..1: above zero it is level with
   you or higher, and in the way. `rise` is metres above your own depth. */
export function reliefAt(rise) {
  if (rise > -LEVEL) return clamp((rise + LEVEL) / (LEVEL * 2), 0.15, 1);
  return -(0.16 + 0.84 * Math.exp((rise + LEVEL) / 55));
}

/* How loud a hunter is at a distance, 0..1. */
export function heard(distance, aggro) {
  const near = 1 - smoothstep(20, EARSHOT * (aggro ? 1.4 : 1), distance);
  return aggro ? Math.max(0.35, near) * (distance < EARSHOT * 1.4 ? 1 : 0) : near * 0.8;
}

/* Scratch: a direction on the dial and a distance, for whatever was asked last. */
const _at = { x: 0, y: 0, d: 0 };

export class Scope {
  constructor(game, canvas) {
    this.game = game;
    this.canvas = canvas;
    this.ctx = canvas && canvas.getContext ? canvas.getContext("2d") : null;
    this.accent = "126, 224, 208";
    this.range = PASSIVE;
    this.time = 0;
    this.timer = 0;
    this.size = 0;
    this.charge = 1;           // 0..1, how ready the next ping is
    this.front = null;         // { x, z, r, next, reach } while one is going out
    const n = SPOKES * RINGS;
    this.atX = new Float32Array(n);
    this.atZ = new Float32Array(n);
    this.atY = new Float32Array(n);
    this.born = new Float32Array(n).fill(-1e6);
    this.slot = 0;
    this.resize();
  }

  resize() {
    if (!this.ctx) return;
    const css = this.canvas.clientWidth || 124;
    const scale = Math.min(2, window.devicePixelRatio || 1);
    const size = Math.round(css * scale);
    if (size === this.size) return;
    this.size = size;
    this.unit = size / 124;    // everything below is drawn as if 124 px wide
    this.canvas.width = size;
    this.canvas.height = size;
    this.plate = null;
  }

  setAccent(rgb) {
    if (rgb === this.accent) return;
    this.accent = rgb;
    this.plate = null;
  }

  ping(range) {
    const p = this.game.sub.position;
    this.range = Math.max(40, range || PASSIVE);
    this.front = { x: p.x, z: p.z, r: 0, next: 0, reach: this.range };
  }

  /* Write the ground down as the front touches it, a ring at a time: sixty
     height samples now and then, instead of a thousand at once. */
  _sweep(dt) {
    const f = this.front;
    if (!f) return;
    f.r += FRONT * dt;
    const world = this.game.world;
    while (f.next < RINGS) {
      const d = rangeAt((f.next + 1) / RINGS, f.reach);
      if (d > f.r) break;
      const skew = (f.next % 2) * 0.5;
      for (let i = 0; i < SPOKES; i += 1) {
        const a = ((i + skew) / SPOKES) * TAU;
        const x = f.x + Math.cos(a) * d;
        const z = f.z + Math.sin(a) * d;
        const k = f.next * SPOKES + i;
        this.atX[k] = x;
        this.atZ[k] = z;
        this.atY[k] = world.heightAt(x, z);
        this.born[k] = this.time;
      }
      f.next += 1;
    }
    if (f.r > f.reach * 1.05) this.front = null;
  }

  update(dt) {
    this.time += dt;
    this._sweep(dt);
    this.timer -= dt;
    if (this.timer > 0 || !this.ctx) return;
    this.timer = RATE;
    this.draw();
  }

  /* The parts that never move, drawn once. */
  _plate() {
    const plate = document.createElement("canvas");
    plate.width = this.size;
    plate.height = this.size;
    const c = plate.getContext("2d");
    const u = this.unit;
    const r = this.size / 2;
    c.translate(r, r);
    const glass = c.createRadialGradient(0, 0, 0, 0, 0, r);
    glass.addColorStop(0, `rgba(${this.accent}, 0.15)`);
    glass.addColorStop(0.55, `rgba(${this.accent}, 0.055)`);
    glass.addColorStop(1, `rgba(${this.accent}, 0.02)`);
    c.fillStyle = "#030a0e";
    c.beginPath();
    c.arc(0, 0, r - 1, 0, TAU);
    c.fill();
    c.fillStyle = glass;
    c.fill();
    c.lineWidth = Math.max(1, u * 0.7);
    c.strokeStyle = `rgba(${this.accent}, 0.13)`;
    for (const t of [0.34, 0.6, 0.86]) {
      c.beginPath();
      c.arc(0, 0, t * r * 0.9, 0, TAU);
      c.stroke();
    }
    // The part of the circle you can see out of the window.
    c.strokeStyle = `rgba(${this.accent}, 0.16)`;
    for (const side of [-1, 1]) {
      c.beginPath();
      c.moveTo(side * 5 * u, -8 * u);
      c.lineTo(side * Math.sin(0.86) * r * 0.86, -Math.cos(0.86) * r * 0.86);
      c.stroke();
    }
    c.strokeStyle = `rgba(${this.accent}, 0.34)`;
    for (let i = 0; i < 36; i += 1) {
      const a = (i / 36) * TAU;
      const long = i % 9 === 0 ? 5 : 2.4;
      c.beginPath();
      c.moveTo(Math.sin(a) * (r - 6 * u), -Math.cos(a) * (r - 6 * u));
      c.lineTo(Math.sin(a) * (r - (6 + long) * u), -Math.cos(a) * (r - (6 + long) * u));
      c.stroke();
    }
    this.plate = plate;
  }

  draw() {
    const c = this.ctx;
    const game = this.game;
    const sub = game.sub;
    const u = this.unit;
    const r = this.size / 2;
    const field = r * 0.9;
    if (!this.plate) this._plate();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.size, this.size);
    c.drawImage(this.plate, 0, 0);
    c.translate(r, r);

    /* World to dial: forward (-sin yaw, -cos yaw) is up. */
    const sin = Math.sin(sub.yaw);
    const cos = Math.cos(sub.yaw);
    const px = sub.position.x;
    const pz = sub.position.z;
    const spot = (x, z) => {
      const dx = x - px;
      const dz = z - pz;
      const d = Math.hypot(dx, dz) || 1e-3;
      _at.x = (dx * cos - dz * sin) / d;
      _at.y = (dx * sin + dz * cos) / d;
      _at.d = d;
      return _at;
    };

    /* The ground. */
    const y = sub.position.y;
    for (let k = 0; k < this.born.length; k += 1) {
      const age = (this.time - this.born[k]) / RELIEF;
      if (age >= 1) continue;
      spot(this.atX[k], this.atZ[k]);
      if (_at.d > this.range) continue;
      const at = dialAt(_at.d, this.range) * field;
      const level = reliefAt(this.atY[k] - y);
      const fade = (1 - age) ** 0.7;
      const wall = level > 0;
      c.fillStyle = `rgba(${wall ? AMBER : this.accent}, ${(Math.abs(level) * fade * (wall ? 0.95 : 0.6)).toFixed(3)})`;
      const s = (wall ? 2.5 : 1.7) * u;
      c.fillRect(_at.x * at - s / 2, _at.y * at - s / 2, s, s);
    }

    /* The front, going out. */
    if (this.front) {
      const at = dialAt(this.front.r, this.range) * field;
      c.strokeStyle = `rgba(${this.accent}, ${(0.7 * (1 - this.front.r / (this.front.reach * 1.05))).toFixed(3)})`;
      c.lineWidth = 1.6 * u;
      c.beginPath();
      c.arc(0, 0, at, 0, TAU);
      c.stroke();
    }

    const mark = (ref, colour, size, alpha) => {
      spot(ref.position.x, ref.position.z);
      if (_at.d > this.range) return;
      const at = dialAt(_at.d, this.range) * field;
      const mx = _at.x * at;
      const my = _at.y * at;
      // A stem for how far above or below you it is.
      const rise = clamp((ref.position.y - y) / 60, -1, 1) * 9 * u;
      c.globalAlpha = alpha;
      if (Math.abs(rise) > 1.5 * u) {
        c.strokeStyle = `rgba(${colour}, 0.5)`;
        c.lineWidth = u;
        c.beginPath();
        c.moveTo(mx, my);
        c.lineTo(mx, my - rise);
        c.stroke();
      }
      c.fillStyle = `rgb(${colour})`;
      c.beginPath();
      c.arc(mx, my - rise, size * u, 0, TAU);
      c.fill();
      c.globalAlpha = 1;
    };

    const hud = game.hud;
    for (const contact of hud ? hud.contacts : []) {
      const age = hud.time - contact.born;
      const alpha = clamp01((6.5 - age) / 2);
      if (alpha <= 0 && !contact.sticky) continue;
      if (contact.kind === "fish") mark(contact.ref, this.accent, 1.7, alpha);
      else mark(contact.ref, contact.kind === "boss" ? VIOLET : RED, contact.kind === "boss" ? 4 : 2.8, Math.max(alpha, 0.4));
    }

    /* The hydrophones. */
    const creatures = game.creatures ? game.creatures.all : [];
    for (const beast of creatures) {
      // What is lying still under the silt makes no noise at all.
      if (!beast.alive || beast.buried) continue;
      spot(beast.position.x, beast.position.z);
      const loud = heard(_at.d, beast.aggro);
      if (loud <= 0.02) continue;
      const a = Math.atan2(_at.y, _at.x) + Math.sin(this.time * 1.7 + beast.position.y) * 0.05;
      const half = 0.12 + loud * 0.2;
      c.strokeStyle = `rgba(${beast.aggro ? RED : AMBER}, ${(loud * (beast.aggro ? 0.75 + 0.25 * Math.sin(this.time * 9) : 0.6)).toFixed(3)})`;
      c.lineWidth = 3.4 * u;
      c.beginPath();
      c.arc(0, 0, r - 7.5 * u, a - half, a + half);
      c.stroke();
    }

    /* Whatever answered the last ping in words: where it is if it is on the
       dial, and which way if it is not. */
    const story = game.story;
    for (const reply of story ? story.replies : []) {
      const fade = story.fadeOf(reply);
      if (fade <= 0) continue;
      spot(reply.word.x, reply.word.z);
      const pulse = 0.72 + 0.28 * Math.sin(this.time * 4 + reply.word.index);
      c.strokeStyle = `hsla(${Math.round(reply.word.hue)}, 85%, 70%, ${(fade * pulse).toFixed(3)})`;
      if (_at.d < this.range) {
        const at = dialAt(_at.d, this.range) * field;
        c.lineWidth = 1.5 * u;
        for (const ring of [4, 7.5]) {
          c.beginPath();
          c.arc(_at.x * at, _at.y * at, ring * u, 0, TAU);
          c.stroke();
        }
      } else {
        const a = Math.atan2(_at.y, _at.x);
        const half = 0.08 + reply.strength * 0.22;
        c.lineWidth = 4 * u;
        c.beginPath();
        c.arc(0, 0, r - 7.5 * u, a - half, a + half);
        c.stroke();
      }
    }

    /* Home, and wherever you are meant to be going. */
    const point = (x, z, colour, home) => {
      spot(x, z);
      const inside = _at.d < this.range;
      const at = inside ? dialAt(_at.d, this.range) * field : r - 7.5 * u;
      c.save();
      c.translate(_at.x * at, _at.y * at);
      c.fillStyle = `rgb(${colour})`;
      if (home) {
        c.rotate(inside ? 0 : Math.atan2(_at.y, _at.x) + Math.PI / 2);
        c.beginPath();
        c.moveTo(0, -4 * u);
        c.lineTo(3.6 * u, 3 * u);
        c.lineTo(-3.6 * u, 3 * u);
        c.fill();
      } else {
        c.rotate(Math.PI / 4);
        c.fillRect(-2.6 * u, -2.6 * u, 5.2 * u, 5.2 * u);
      }
      c.restore();
    };
    const station = game.world.stationPosition;
    const goal = hud && hud.goal && hud.goal.target;
    if (goal && Math.hypot(goal.x - station.x, goal.z - station.z) > 1) point(goal.x, goal.z, CYAN, false);
    point(station.x, station.z, AMBER, true);

    /* You. */
    c.fillStyle = "#eaf6f4";
    c.beginPath();
    c.moveTo(0, -5 * u);
    c.lineTo(3.2 * u, 4 * u);
    c.lineTo(0, 2.2 * u);
    c.lineTo(-3.2 * u, 4 * u);
    c.fill();

    /* How soon you can ask again. */
    c.lineWidth = 2 * u;
    c.strokeStyle = `rgba(${this.accent}, ${this.charge >= 1 ? 0.75 : 0.4})`;
    c.beginPath();
    c.arc(0, 0, r - 2.2 * u, -Math.PI / 2, -Math.PI / 2 + TAU * clamp01(this.charge));
    c.stroke();
  }

  dispose() {
    this.ctx = null;
    this.plate = null;
  }
}
