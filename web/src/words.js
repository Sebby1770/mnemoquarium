/* The words you lost. Pure: no three.js, no DOM, nothing that needs a GPU.
 *
 * The phrase you typed grew the fish, and until now that was the last anybody
 * heard of it. But something had to sink for all this to grow round. Each word
 * is lying somewhere in its own band of the sea, still saying itself, too
 * quietly to hear over the pumps. Ping and it answers. Go to it, put the lamps
 * out, hold still, and it writes itself in the water.
 *
 * This module knows where the words fell, how well you can hear them, what it
 * takes to coax one out, and what the phrase looks like with some of it
 * missing. story.js does the rest. */

import { TAU, clamp, clamp01, lerp, makeRng, smoothstep } from "./util.js";

export const WORDS = {
  hear: 1800,        // metres: a ping further off than this gets no answer
  near: 150,         // metres: where you start to see it
  reach: 24,         // metres: close enough for it to trust you
  still: 3.4,        // m/s: any faster and it scatters
  hold: 7,           // seconds of darkness and quiet that it asks for
  lift: 8,           // how far off the bottom it hangs
  apart: 260,        // no two lie closer than this
};

const FRONT = 150;   // m/s, the sonar front; an answer has to come all the way back

/* ------------------------------------------------------------- the phrase */

/* The phrase cut at the same places engine.js cuts it, but keeping what the
   player typed round each word: capitals, commas and all. `lost` is the species
   list, `found` the indices recovered so far. A word past the eighth never grew
   a fish, so it was never lost.
 * -> [{ text, index, known, tight }]; `tight` sits against the one before it. */
export function phraseParts(phrase, lost, found) {
  const have = new Set(found || []);
  const byWord = new Map((lost || []).map((sp, i) => [sp.word, sp.index == null ? i : sp.index]));
  const parts = [];
  let matched = false;
  for (const chunk of String(phrase || "").split(/\s+/).filter(Boolean)) {
    // "rain-soaked" is two words to the engine, and "don't" is one.
    const cuts = [...chunk.matchAll(/[a-z0-9']+/gi)]
      .map((m) => ({ at: m.index, end: m.index + m[0].length, word: m[0].toLowerCase().replace(/^'+|'+$/g, "") }))
      .filter((m) => m.word);
    if (!cuts.length) {
      parts.push({ text: chunk, index: -1, known: true, tight: false });
      continue;
    }
    cuts.forEach((cut, i) => {
      const from = i ? cuts[i - 1].stop : 0;
      // Whatever stands between two words belongs to the first of them.
      cut.stop = i === cuts.length - 1 ? chunk.length : cuts[i + 1].at;
      const index = byWord.has(cut.word) ? byWord.get(cut.word) : -1;
      if (index >= 0) matched = true;
      parts.push({ text: chunk.slice(from, cut.stop), index, known: index < 0 || have.has(index), tight: i > 0 });
    });
  }
  if (matched || !byWord.size) return parts;
  // A phrase the engine has no letters for grew one fish, called silence. The
  // phrase was still said: it all comes back when that does.
  const only = [...byWord.values()][0];
  return parts.map((p) => ({ ...p, index: only, known: have.has(only) }));
}

/* What stands in for a word you have not got back yet. */
export function blank(text) {
  return "·".repeat(clamp(String(text || "").length, 3, 10));
}

export function joinParts(parts, show = (p) => p.text) {
  return parts.map((p, i) => `${i && !p.tight ? " " : ""}${show(p)}`).join("");
}

export function phraseSoFar(phrase, lost, found) {
  return joinParts(phraseParts(phrase, lost, found), (p) => (p.known ? p.text : blank(p.text)));
}

/* Break a phrase into lines short enough to read at a glance, wider when there
   is a lot of it. */
export function wrapPhrase(text) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const most = clamp(Math.round(Math.sqrt(String(text || "").length) * 2.9), 14, 42);
  const lines = [];
  for (const word of words) {
    const line = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
    if (lines.length && line.length <= most) lines[lines.length - 1] = line;
    else lines.push(word);
  }
  return lines.length ? lines : [""];
}

/* --------------------------------------------------------------- the floor */

/* How deep in its band a word lies: never right at the lip, never so close to
   the bottom of the band that it belongs to the next casing. */
function depthFor(rng, zone, maxDepth) {
  const bottom = Math.min(zone.bottom, maxDepth);
  return lerp(zone.top, bottom, 0.22 + rng.random() * 0.42);
}

function slopeAt(heightAt, x, z, e = 10) {
  return Math.hypot(heightAt(x + e, z) - heightAt(x - e, z), heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
}

/* The most level ground within a stone's throw of a grid spot, still inside
   the band. */
function settle({ heightAt, step }, spot, top, bottom) {
  let best = null;
  for (let i = -2; i <= 2; i += 1) {
    for (let j = -2; j <= 2; j += 1) {
      const x = spot.x + i * step * 0.18;
      const z = spot.z + j * step * 0.18;
      const depth = -heightAt(x, z);
      if (depth < top || depth > bottom) continue;
      const cost = slopeAt(heightAt, x, z) * 100 + Math.hypot(i, j);
      if (!best || cost < best.cost) best = { x, z, depth, cost };
    }
  }
  return best || spot;
}

/* Where every word fell, given the seabed's survey. Same phrase, same places.
 * -> [{ index, word, glyph, hue, x, y, z, depth, floor }] in phrase order */
export function placeWords(seed, species, survey, { origin = { x: 0, z: 0 }, maxDepth = 1500 } = {}) {
  const out = [];
  (species || []).forEach((sp, i) => {
    const index = sp.index == null ? i : sp.index;
    const rng = makeRng(seed, "word", index, sp.word);
    const zone = sp.zone || { top: 0, bottom: 90 };
    const lean = rng.random() * TAU;      // the way this word would rather have drifted
    const want = depthFor(rng, zone, maxDepth);
    const top = zone.top + 4;
    const bottom = Math.min(zone.bottom, maxDepth) - 2;

    let best = null;
    for (const spot of survey.spots) {
      const dx = spot.x - origin.x;
      const dz = spot.z - origin.z;
      const far = Math.hypot(dx, dz);
      if (far < 170) continue;
      const turn = 1 - Math.cos(Math.atan2(dz, dx) - lean);
      // Outside its band is a last resort, for a sea that has no floor there.
      const stray = spot.depth < top ? top - spot.depth : Math.max(0, spot.depth - bottom);
      const crowd = out.some((o) => Math.hypot(o.x - spot.x, o.z - spot.z) < WORDS.apart + survey.step * 0.6);
      const cost = far * (1 + turn * 0.3) + Math.abs(spot.depth - want) * 5 + stray * 400 + (crowd ? 9000 : 0);
      if (!best || cost < best.cost) best = { ...spot, cost };
    }
    const at = settle(survey, best, top, bottom);
    const depth = Math.max(6, at.depth - WORDS.lift);
    out.push({
      index, word: sp.word, glyph: sp.glyph || "·", hue: Number(sp.hue) || 0,
      x: at.x, y: -depth, z: at.z, depth, floor: at.depth,
    });
  });
  return out;
}

/* Where all of it is, in one sea: the words, and the door. The floor is levelled
   for the door as it is chosen, so this comes before anything is built on it. */
export function layOut(seed, species, seabed) {
  const survey = seabed.survey();
  const origin = seabed.stationPosition;
  const words = placeWords(seed, species, survey, { origin });
  const door = placeDoor(survey, { origin, words });
  door.depth = seabed.level(door);
  return { words, door };
}

/* How good a place this is to stand a door: how rough the ground is just round
   it, and the way it could face with the least in front of it. A door you only
   see once you are round the last rock is a door nobody finds. */
const ROUND = 24;                // directions looked in
const OUT = [9, 14, 22, 34, 50, 72];
const APPROACH = 7;              // half the width of the way up to it

export function outlook(heightAt, x, z) {
  const here = heightAt(x, z);
  const rise = OUT.map((r) => Array.from({ length: ROUND }, (_, i) => {
    const a = (i / ROUND) * TAU;
    return heightAt(x + Math.sin(a) * r, z + Math.cos(a) * r) - here;
  }));
  const rough = Math.max(...rise[0].map(Math.abs));
  let facing = 0;
  let blocked = Infinity;
  let least = Infinity;
  for (let i = 0; i < ROUND; i += 1) {
    let across = 0;              // the worst thing standing in the way
    let beside = 0;              // and how shut in it feels
    for (let k = 0; k < OUT.length; k += 1) {
      const allow = 0.6 + OUT[k] * 0.05;
      for (let turn = -4; turn <= 4; turn += 1) {
        const up = Math.max(0, rise[k][(i + turn + ROUND) % ROUND] - allow);
        if (OUT[k] * Math.abs(Math.sin((turn / ROUND) * TAU)) <= APPROACH) across = Math.max(across, up);
        beside += up;
      }
    }
    const cost = across + beside * 0.02;
    if (cost < least) { least = cost; blocked = across; facing = i; }
  }
  return { rough, blocked, yaw: (facing / ROUND) * TAU };
}

/* Deep, level, open ground that is not further off than it needs to be, and
   short of the rim, where the current starts turning people back. That is where
   the door stands. */
export function placeDoor(survey, { origin = { x: 0, z: 0 }, maxDepth = 1560, within = 3300, words = [] } = {}) {
  const { spots, heightAt, step } = survey;
  const worth = (x, z, depth) => (depth > maxDepth ? maxDepth * 2 - depth * 2.2 : depth)
    - Math.hypot(x - origin.x, z - origin.z) * 0.05
    - Math.max(0, Math.hypot(x, z) - within) * 4
    - (words.some((w) => Math.hypot(w.x - x, w.z - z) < 220) ? 200 : 0);
  // Three passes, each looking harder at fewer places.
  const rough = [];
  for (const s of best(spots, 40, (q) => worth(q.x, q.z, q.depth))) {
    for (let i = -1; i <= 1; i += 1) {
      for (let j = -1; j <= 1; j += 1) {
        const x = s.x + i * step * 0.33;
        const z = s.z + j * step * 0.33;
        const depth = i || j ? -heightAt(x, z) : s.depth;
        if (depth <= maxDepth) rough.push({ x, z, depth });
      }
    }
  }
  const level = best(rough, 26, (q) => worth(q.x, q.z, q.depth) - slopeAt(heightAt, q.x, q.z, 16) * 420)
    .map((q) => ({ ...q, ...outlook(heightAt, q.x, q.z) }));
  const [at] = best(level, 1, (q) => worth(q.x, q.z, q.depth) - q.rough * 22 - q.blocked * 60);
  return { x: at.x, z: at.z, depth: at.depth, yaw: at.yaw };
}

function best(list, n, score) {
  return list.map((it) => [score(it), it]).sort((a, b) => b[0] - a[0]).slice(0, n).map(([, it]) => it);
}

/* ------------------------------------------------------------- the hearing */

/* What a ping from here gets back: every word in earshot that is still lost,
   nearest first, with how long its answer takes and how loud it is. */
export function answers(words, found, from) {
  const have = new Set(found || []);
  const out = [];
  for (const w of words) {
    if (have.has(w.index)) continue;
    const distance = Math.hypot(w.x - from.x, w.y - from.y, w.z - from.z);
    if (distance > WORDS.hear) continue;
    out.push({
      word: w,
      distance,
      delay: Math.min(6, (distance * 2) / FRONT),
      strength: clamp01(1 - distance / WORDS.hear) ** 1.4,
    });
  }
  return out.sort((a, b) => a.distance - b.distance);
}

/* What it wants from you just now, for the line at the top of the glass. */
export function advice({ distance, lamps, speed }) {
  if (distance > WORDS.reach) return "closer";
  if (lamps) return "lamps";
  if (speed > WORDS.still) return "still";
  return "listen";
}

/* One step of coaxing. `form` runs 0 (a drift of sparks) to 1 (a word). Light
   and hurry undo it, but never as fast as patience does it. */
export function coax(form, dt, now) {
  if (now.distance > WORDS.reach * 1.6) return Math.max(0, form - dt * 0.22);
  switch (advice(now)) {
    case "listen": {
      const close = 1 - 0.35 * smoothstep(WORDS.reach * 0.5, WORDS.reach, now.distance);
      return Math.min(1, form + (dt / WORDS.hold) * close);
    }
    case "lamps": return Math.max(0, form - dt * 0.2);
    case "still": return Math.max(0, form - dt * 0.1);
    default: return form;
  }
}

/* What the Hull wires you for one. Deeper words are harder to carry. */
export function wordFee(depth) {
  return Math.round((120 + Math.max(0, depth) * 0.6) / 10) * 10;
}

/* The word to go after next: one you have already heard, or failing that the
   nearest, and never one your casing cannot reach. */
export function nextWord(words, found, heard, from, rating) {
  const have = new Set(found || []);
  const known = new Set(heard || []);
  let best = null;
  let bestCost = Infinity;
  for (const w of words) {
    if (have.has(w.index) || w.depth > rating - 6) continue;
    const cost = Math.hypot(w.x - from.x, w.z - from.z) + (known.has(w.index) ? 0 : 5000);
    if (cost < bestCost) {
      bestCost = cost;
      best = w;
    }
  }
  return best;
}

/* ---------------------------------------------------------- what gets said */

/* The line for each word as it comes back. The first, the last and the one
   before it are always the same; the ones between keep their order. */
const BETWEEN = [
  "it is your own voice. you would know it anywhere.",
  "the fish grew round it, the way a pearl does.",
  "you had forgotten there was more.",
  "it has been saying it the whole time, to nobody.",
  "you said it fast, as if it did not matter.",
  "it is warmer than the water.",
];

export function lineFor(word, nth, total) {
  const said = `"${word}".`;
  if (nth >= total) {
    return total === 1
      ? `${said} that is all there was. somewhere under you, a door is open.`
      : `${said} that is all of them. somewhere under you, a door is open.`;
  }
  if (nth === 1) return `${said} somebody said that once, out loud, and it sank.`;
  if (nth === total - 1) return `${said} one more, and it will mean something again.`;
  return `${said} ${BETWEEN[(nth - 2) % BETWEEN.length]}`;
}
