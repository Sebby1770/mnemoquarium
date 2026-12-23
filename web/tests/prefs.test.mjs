/* Your own settings, and a sea kept in a file. */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
const P = await import("../src/prefs.js");
const save = await import("../src/save.js");
const goals = await import("../src/goals.js");
const { HOTKEYS } = await import("../src/config.js");
const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const everyKey = () => Object.values(P.prefs.keys).flat();

test("out of the box every key is where it always was", () => {
  for (const [action, codes] of Object.entries(HOTKEYS)) for (const code of codes) assert.equal(P.actionFor(code), action);
  assert.equal(P.actionFor("KeyV"), "cabin");
  assert.equal(P.prefs.fov, 78);
  assert.equal(P.keyFor("lights"), "F");
});

test("moving a key moves it everywhere it is named", () => {
  assert.equal(P.bind("lights", "KeyL"), null);
  assert.equal(P.actionFor("KeyL"), "lights");
  assert.equal(P.actionFor("KeyF"), null);
  assert.match(goals.verbs("mouse").lamps, /\(L\)/);
  assert.match(goals.verbs("pad").lamps, /\(Y\)/, "a controller does not care");
  assert.equal(JSON.parse(store.get(P.PREFS_KEY)).keys.lights[0], "KeyL");
});

test("taking somebody else's key gives them yours, and nothing goes without", () => {
  assert.equal(P.bind("sonar", "KeyE"), "dock");
  assert.equal(P.actionFor("KeyE"), "sonar");
  assert.equal(P.actionFor("KeyR"), "dock");
  assert.equal(P.bind("down", "KeyW"), "forward");
  for (const [id] of P.ACTIONS) assert.ok(P.prefs.keys[id].length, `${id} has a key`);
  assert.equal(new Set(everyKey()).size, everyKey().length, "no key does two things");
});

test("escape and the computer's own keys are not for sale", () => {
  for (const code of ["Escape", "MetaLeft", "F5", "", null, "<b>"]) {
    const before = JSON.stringify(P.prefs.keys);
    P.bind("lights", code);
    assert.equal(JSON.stringify(P.prefs.keys), before);
  }
  assert.equal(P.actionFor("Escape"), "pause");
  P.resetKeys();
  assert.deepEqual(P.prefs.keys.sonar, ["KeyR"]);
});

test("a broken settings blob still leaves a boat you can steer", () => {
  for (const raw of [null, 4, "x", [], { keys: {} }, { keys: { forward: ["KeyW"] }, fov: "wide" }, { fov: 9000, size: -3, motion: "wild" }]) {
    const p = P.clean(raw);
    for (const [id] of P.ACTIONS) assert.ok(p.keys[id].length);
    assert.ok(p.fov >= P.FOV.least && p.fov <= P.FOV.most);
    assert.ok(p.size >= P.SIZE.least && p.size <= P.SIZE.most);
    assert.ok(P.MOTIONS.includes(p.motion));
  }
});

test("asking for less movement is obeyed whatever the browser says", () => {
  P.setPrefs({ motion: "less" });
  assert.equal(P.still(), true);
  P.setPrefs({ motion: "full" });
  assert.equal(P.still(), false);
  P.setPrefs({ motion: "auto" });
});

test("nothing listens for a movable key behind the settings' back", () => {
  const own = new Set(["config.js", "prefs.js", "sub.js"]);
  for (const file of readdirSync(join(web, "src"))) {
    if (own.has(file)) continue;
    const text = readFileSync(join(web, "src", file), "utf8");
    assert.ok(!/["']Key[A-Z]["']|HOTKEYS/.test(text), `${file} names a key directly`);
  }
});

test("every key written on the page is one that can be moved", () => {
  const known = new Set(P.ACTIONS.map(([id]) => id));
  const html = readFileSync(join(web, "play.html"), "utf8");
  const named = [...html.matchAll(/data-bound="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(named.length > 12);
  for (const id of named) assert.ok(known.has(id), id);
});

test("a sea goes into a file and comes back the same", () => {
  const p = save.newProfile("My grandmother's kitchen", 9);
  p.credits = 4321;
  p.upgrades.pressure = 3;
  p.stats.deepest = 612;
  p.story.found.push(0, 2);
  const back = save.unpackSea(save.packSea(p));
  assert.deepEqual({ ...back, updated: 0 }, { ...save.migrate(p), updated: 0 });
});

test("a file can only carry what a save can", () => {
  for (const raw of ["", "{", "[]", "null", JSON.stringify({ sea: {} }), JSON.stringify({ mnemoquarium: 1, sea: { phrase: "" } }), 7, "x".repeat(3e6)]) {
    assert.equal(save.unpackSea(raw), null);
  }
  const back = save.unpackSea(JSON.stringify({ mnemoquarium: 1, sea: { phrase: "salt", credits: 1e99, evil: "<script>", upgrades: { pressure: 99 } } }));
  assert.equal(back.evil, undefined);
  assert.ok(Number.isFinite(back.credits) && back.upgrades.pressure <= 5);
});
