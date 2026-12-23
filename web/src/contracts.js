/* Work the Hull will pay for. Pure: no three.js, no DOM.
 *
 * Three slips on a board by the exchange. Each asks for something the goal
 * chain never does: a particular fish, a number read off the deep, a
 * photograph, a long way in the dark. A slip is written once, for the boat you
 * have that day, and after that it is what it is: the save keeps the slip and
 * not the recipe, so a refit never changes a job you have already taken.
 *
 * A slip is plain data:
 *   { kind, target, need, mark, fee, note, taken, progress }
 * `target` is a species index, a creature id or an animal id; `mark` is a depth,
 * or a price for "prize". */

import { clamp, makeRng, randInt, weightedPick } from "./util.js";

export const SLOTS = 3;

/* What a plain job pays, by how many casings you have bought. Four or five of
   them buy the next casing, if you sell nothing else. */
const WORTH = [80, 180, 420, 900, 1900, 2400];
const DEEPEST = 1500;   // the floor does not go much further, and the door is there

const NUMBER = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight"];
const tens = (n) => Math.round(n / 10) * 10;
const pick = (rng, list) => list[rng.randrange(list.length)];
const a = (name) => `${/^[aeiou]/i.test(name) ? "an" : "a"} ${name}`;

/* ctx, for writing slips:
 * {
 *   tier, rating, slots,
 *   species: [{ index, top, value, seen }],   value: what a common one sells for
 *   hunters: [{ id, hp, top }],               only ordinary ones
 *   subjects: [{ id, top, risky }],           what there is to photograph
 *   surveys,                                  landmarks left that this casing reaches
 * } */
const JOBS = {
  bring: {
    weight: 3,
    notes: [
      "the tank is looking empty. they did not say which tank.",
      "somebody upstairs wants to hear them.",
      "they are counted in. nobody has ever seen them counted out.",
    ],
    write(rng, ctx) {
      const known = ctx.species.filter((s) => s.seen && s.top < ctx.rating - 20);
      if (!known.length) return null;
      const need = randInt(rng, 2, clamp(ctx.slots - 2, 2, 4));
      return { target: pick(rng, known).index, need, worth: 0.45 + need * 0.2 };
    },
  },
  prize: {
    weight: 2,
    notes: [
      "the buyer did not say what kind. only what it should cost.",
      "it has to be the sort of fish you would lie about.",
      "not a big one. a good one.",
    ],
    write(rng, ctx) {
      const within = ctx.species.filter((s) => s.top < ctx.rating - 20);
      if (!within.length) return null;
      // Past anything common, and within reach of a rare one from the same band.
      const best = Math.max(...within.map((s) => s.value));
      return { mark: Math.max(10, Math.round((best * (2.3 + rng.random())) / 5) * 5), worth: 1.1 };
    },
  },
  depth: {
    weight: 2,
    notes: [
      "the old instruments have stopped agreeing. take ours down and bring it back.",
      "write the number down. do not write down anything else you see.",
      "it only counts if you come home with it.",
    ],
    write(rng, ctx) {
      return { mark: tens(Math.min(DEEPEST, ctx.rating * (0.74 + rng.random() * 0.18))), worth: 0.9 };
    },
  },
  cull: {
    weight: 2,
    notes: [
      "they have started following the tender home.",
      "two boats came back with the same teeth in them.",
      "nobody is asking you to enjoy it.",
    ],
    write(rng, ctx) {
      const about = ctx.hunters.filter((h) => h.top < ctx.rating - 40);
      if (!about.length) return null;
      const h = pick(rng, about);
      const need = h.hp < 45 ? randInt(rng, 3, 5) : h.hp < 130 ? randInt(rng, 1, 2) : 1;
      return { target: h.id, need, worth: 0.8 + Math.min(1, (h.hp * need) / 420) };
    },
  },
  survey: {
    weight: 1.5,
    notes: [
      "the chart has a hole in it. put your name in the hole.",
      "there is a rumour somebody keeps starting. go and end it.",
    ],
    write(rng, ctx) {
      return ctx.surveys > 0 ? { worth: 1 } : null;
    },
  },
  photo: {
    weight: 2.5,
    notes: [
      "nobody believes the drawing.",
      "the last one came back black. get closer.",
      "for the wall. there is a space on the wall.",
    ],
    write(rng, ctx) {
      const about = ctx.subjects.filter((s) => s.top < ctx.rating - 20);
      if (!about.length) return null;
      const s = pick(rng, about);
      return { target: s.id, worth: s.risky ? 1.25 : 0.8 };
    },
  },
  dark: {
    weight: 2,
    notes: [
      "something down there has learned what lamps mean.",
      "they want to know what the sea does when it thinks nobody is looking.",
      "you will want to put them on. do not.",
    ],
    write(rng, ctx) {
      const need = randInt(rng, 3, 6) * 100;
      return { need, mark: tens(ctx.rating * (0.42 + rng.random() * 0.2)), worth: 0.6 + need / 1000 };
    },
  },
};

export const KINDS = Object.keys(JOBS);

/* Write one slip. `others` are the slips already up: no two ask for the same
   sort of thing. There is always a depth to go and read. */
export function writeSlip(seed, serial, ctx, others = []) {
  const rng = makeRng(seed, "slip", serial);
  const up = new Set(others.filter(Boolean).map((s) => s.kind));
  const left = KINDS.filter((k) => !up.has(k));
  while (left.length) {
    const kind = weightedPick(rng, left.map((k) => [k, JOBS[k].weight]));
    const job = JOBS[kind].write(rng, ctx);
    left.splice(left.indexOf(kind), 1);
    if (!job) continue;
    const base = WORTH[clamp(ctx.tier, 0, WORTH.length - 1)];
    return {
      kind,
      target: job.target ?? null,
      need: job.need || 1,
      mark: job.mark || 0,
      fee: Math.max(20, tens(base * job.worth * (0.9 + rng.random() * 0.2))),
      note: rng.randrange(JOBS[kind].notes.length),
      taken: 0,
      progress: 0,
    };
  }
  return null;
}

/* Whether a slip out of a save still means anything in this sea. */
export function readable(slip, names) {
  if (!slip || !JOBS[slip.kind] || !(slip.need > 0) || !(slip.fee > 0)) return false;
  if (["bring", "cull", "photo"].includes(slip.kind)) return !!names(slip.kind, slip.target);
  return ["survey"].includes(slip.kind) || slip.mark > 0;
}

/* The words on a slip. `names(kind, target)` knows what things are called. */
export function wording(slip, names) {
  const n = NUMBER[slip.need] || String(slip.need);
  const name = names(slip.kind, slip.target);
  const note = JOBS[slip.kind].notes[slip.note] || JOBS[slip.kind].notes[0];
  switch (slip.kind) {
    case "bring": return { title: `${name}, ${n} of them`, ask: "alive, and sold at the exchange", note };
    case "prize": return { title: `One fish worth ${slip.mark} credits`, ask: "or more, sold at the exchange", note };
    case "depth": return { title: `A reading from ${slip.mark} m`, ask: "go that deep, and come back to the Hull", note };
    case "cull": return { title: slip.need > 1 ? `${name}, ${n} of them` : `One ${name}`, ask: "dead", note };
    case "survey": return { title: "A place nobody has surveyed", ask: "any rumour on the chart will do", note };
    case "photo": return { title: `A photograph of ${a(name)}`, ask: "close enough to tell what it is", note };
    default: return { title: `${slip.need} m with the lamps out`, ask: `in one go, below ${slip.mark} m`, note };
  }
}

export function complete(slip) {
  return !!slip && slip.progress >= slip.need;
}

/* How far along it is, for the slip and the hold. */
export function standing(slip) {
  if (complete(slip)) return "done · paid at the Hull";
  switch (slip.kind) {
    case "bring": case "cull": return `${slip.progress} of ${slip.need}`;
    case "depth": return slip.progress > 0 ? "read · bring it home" : `below ${slip.mark} m`;
    case "dark": return `${Math.floor(slip.progress / 10) * 10} of ${slip.need} m`;
    default: return "not yet";
  }
}

/* What a slip makes of something that happened: the new progress. Events:
 *   { type: "sold", goods: [{ speciesIndex, value, kind }] }
 *   { type: "killed", id }, { type: "surveyed" }, { type: "photo", subjects: [id] }
 *   { type: "under", depth, moved, lamps }   every tick of a dive
 *   { type: "home" }, { type: "lost" } */
export function advance(slip, e) {
  const p = slip.progress;
  if (!slip.taken || complete(slip)) return p;
  const fish = e.type === "sold" ? (e.goods || []).filter((g) => g && g.kind !== "trophy") : [];
  let next = p;
  switch (slip.kind) {
    case "bring": next = p + fish.filter((g) => g.speciesIndex === slip.target).length; break;
    case "prize": next = fish.some((g) => g.value >= slip.mark) ? 1 : p; break;
    case "cull": next = p + (e.type === "killed" && e.id === slip.target ? 1 : 0); break;
    case "survey": next = p + (e.type === "surveyed" ? 1 : 0); break;
    case "photo": next = e.type === "photo" && (e.subjects || []).includes(slip.target) ? 1 : p; break;
    case "depth":
      if (e.type === "under" && e.depth >= slip.mark) next = Math.max(p, 0.5);
      else if (e.type === "home" && p > 0) next = 1;
      else if (e.type === "lost") next = 0;
      break;
    case "dark":
      if (e.type === "lost" || e.type === "home") next = 0;
      else if (e.type === "under") next = e.lamps || e.depth < slip.mark ? 0 : p + Math.max(0, e.moved);
      break;
    default: break;
  }
  return Math.min(slip.need, next);
}
