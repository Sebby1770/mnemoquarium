/* The goal chain with a story in it, and the part of a save that remembers. */
import assert from "node:assert/strict";
import test from "node:test";

const goals = await import("../src/goals.js");
const save = await import("../src/save.js");

const SEA = { words: [{ index: 0, depth: 60 }, { index: 1, depth: 170 }, { index: 2, depth: 380 }, { index: 3, depth: 640 }, { index: 4, depth: 1180 }] };
const fresh = () => save.newProfile("forgotten kiosk under neon rain", 7);
const casings = 5;

/* Plays the chain the way a careful player would: does whatever it asks. */
function play(sea) {
  const p = fresh();
  const order = [];
  for (let guard = 0; guard < 60; guard += 1) {
    const step = goals.currentStep(p, sea);
    if (!step) return order;
    order.push(step.id);
    const rating = [140, 280, 460, 700, 1050, 1650][p.upgrades.pressure || 0];
    const take = (depth) => {
      for (const w of sea.words) {
        if (w.depth > depth || p.story.found.includes(w.index)) continue;
        assert.ok(w.depth <= rating - 6, `${step.id} asks for a word at ${w.depth} m with a ${rating} m casing`);
        p.story.found.push(w.index);
        if (step.id === "word") return;
      }
    };
    switch (step.id) {
      case "beam": p.stats.discovered.push(0); break;
      case "sell": p.stats.fishSold += 1; break;
      case "sight": p.stats.sighted.push("turtle"); break;
      case "survey": p.stats.landmarks.push("lm-1"); break;
      case "word": take(rating - 6); break;
      case "words2": take(450); break;
      case "words3": take(690); break;
      case "words4": take(1040); break;
      case "words": take(9999); break;
      case "door": p.story.door = 1; break;
      case "kelp": case "twilight": case "midnight": case "abyss": {
        const to = { kelp: 90, twilight: 240, midnight: 520, abyss: 980 }[step.id];
        assert.ok(to <= rating, `${step.id} is below a ${rating} m casing`);
        p.stats.deepest = to;
        break;
      }
      default: p.upgrades.pressure = (p.upgrades.pressure || 0) + 1;
    }
  }
  return assert.fail(`the chain never ends: ${order.join(" ")}`);
}

test("the chain can be followed from the first fish to the door, and never asks for more than the casing takes", () => {
  const order = play(SEA);
  assert.equal(order[0], "beam");
  assert.equal(order.at(-1), "door");
  assert.equal(order.filter((id) => id.startsWith("casing")).length, casings);
  assert.ok(order.indexOf("word") < order.indexOf("casing2"), "the story starts in the shallows");
  // A sea of one word still has an end.
  assert.equal(play({ words: [{ index: 0, depth: 60 }] }).at(-1), "door");
  // Every band has its own errand when every band has a word.
  for (const id of ["words2", "words3", "words"]) assert.ok(order.includes(id), id);
});

test("somebody who does not know this sea is not asked for its words", () => {
  const p = fresh();
  p.stats = { ...p.stats, discovered: [0], fishSold: 1, sighted: ["turtle"], landmarks: ["lm-1"], deepest: 1200 };
  p.upgrades.pressure = 5;
  assert.equal(goals.currentStep(p), null);
  assert.equal(goals.currentStep(p, SEA).id, "word");
  assert.equal(goals.stepIndex(p), goals.CHAIN.length);
});

test("every step has something to say in every pair of hands", () => {
  for (const step of goals.CHAIN) {
    for (const input of ["mouse", "pad", "touch"]) {
      for (const docked of [true, false]) {
        const ctx = {
          profile: fresh(), input, docked, sub: { x: 0, z: 0, depth: 30 }, station: { x: 0, z: 0 },
          floor: null, rumour: null, casingCost: 400, word: null, found: 1, total: 5, door: { x: 900, z: 0, depth: 1540 },
        };
        const said = goals.objectiveFor(step, ctx);
        assert.ok(said && said.text && !/undefined|null|NaN/.test(said.text), `${step.id}: ${said && said.text}`);
      }
    }
  }
});

test("a word you have heard is pointed at, and one you have not is not given away", () => {
  const step = goals.CHAIN.find((s) => s.id === "words");
  const ctx = { profile: fresh(), input: "mouse", sub: { x: 0, z: 0 }, station: { x: 0, z: 0 }, found: 2, total: 5 };
  const heard = goals.objectiveFor(step, { ...ctx, word: { x: 300, z: 0, depth: 610, heard: true, near: true } });
  assert.match(heard.text, /2 of 5 words · a voice bears E · 300 m · 610 m down/);
  assert.ok(heard.target);
  const near = goals.objectiveFor(step, { ...ctx, word: { x: 300, z: 0, depth: 610, heard: false, near: true } });
  assert.equal(near.target, null);
  assert.match(near.text, /ping/);
});

test("the word beside you is coaxed in the words for your hands", () => {
  assert.match(goals.coaxing({ ask: "lamps", distance: 12, form: 0 }, "mouse").text, /\(F\)/);
  assert.match(goals.coaxing({ ask: "lamps", distance: 12, form: 0 }, "pad").text, /\(Y\)/);
  assert.match(goals.coaxing({ ask: "closer", distance: 61, form: 0 }, "touch").text, /61 m/);
  assert.equal(goals.coaxing({ ask: "listen", distance: 5, form: 0.9 }, "mouse").urgent, true);
});

test("what you have found survives a save, and nothing else gets in", () => {
  const p = fresh();
  assert.deepEqual(p.story, { found: [], heard: [], door: 0 });
  p.story = { found: [0, 3, 3, 99, -1, "x"], heard: [1, "2", null], door: 1, more: "<script>" };
  p.stats.time = 5321.4;
  const back = save.migrate(JSON.parse(JSON.stringify(p)));
  assert.deepEqual(back.story.found, [0, 3]);
  assert.ok(back.story.heard.includes(1) && back.story.heard.every((i) => Number.isInteger(i) && i >= 0 && i < 8));
  assert.equal(back.story.door, 1);
  assert.deepEqual(Object.keys(back.story).sort(), ["door", "found", "heard"]);
  assert.ok(Math.abs(back.stats.time - 5321) < 1);
  // A save from before there was a story starts it from the beginning.
  const old = JSON.parse(JSON.stringify(p));
  delete old.story;
  delete old.stats.time;
  assert.deepEqual(save.migrate(old).story, { found: [], heard: [], door: 0 });
  assert.equal(save.migrate(old).stats.time, 0);
});
