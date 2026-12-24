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
/* The computer's own "reduce motion" switch, as Chromium does it: somebody who
   reads `matches` before the event is delivered has had the news, and the event
   never comes. */
const motion = {
  on: false, known: false, asked: 0, heard: null,
  get matches() { this.known = this.on; return this.on; },
  addEventListener(name, fn) { this.heard = fn; },
  deliver() {
    if (this.known === this.on) return;
    this.known = this.on;
    this.heard?.({ matches: this.on });
  },
};
globalThis.matchMedia = () => { motion.asked += 1; return motion; };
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

test("the computer's motion switch is heard while the game is open, and asked for once", () => {
  P.setPrefs({ motion: "auto" });
  assert.equal(P.still(), false);
  let told = 0;
  const off = P.onPrefs(() => { told += 1; });
  motion.on = true;
  P.still();               // a frame is drawn before the news arrives
  motion.deliver();
  assert.equal(told, 1, "nobody was told");
  assert.equal(P.still(), true);
  for (let i = 0; i < 100; i += 1) P.still();
  assert.equal(motion.asked, 1, "one query, not one a frame");
  motion.on = false;
  motion.deliver();
  assert.equal(P.still(), false, "and back again");
  off();
});

test("no movable key is written by hand on the page or in a prompt", () => {
  const files = ["play.html", ...readdirSync(join(web, "src")).map((f) => join("src", f))];
  for (const file of files) {
    const text = readFileSync(join(web, file), "utf8");
    for (const [, cap] of text.matchAll(/<kbd>([^<$]*)<\/kbd>/g)) {
      assert.ok(["LMB", "RMB", "Esc"].includes(cap), `${file} says ${cap} whatever you choose`);
    }
  }
  const html = readFileSync(join(web, "play.html"), "utf8");
  for (const n of [1, 2, 3, 4]) assert.ok(html.includes(`data-bound="weapon${n}"`), `weapon ${n}`);
  assert.match(readFileSync(join(web, "src", "hud.js"), "utf8"), /dataset\.bound = `weapon\$\{i \+ 1\}`/);
});

/* As much of a page as a list of rows needs. */
class Node {
  constructor(tag) { Object.assign(this, { tag, kids: [], dataset: {}, on: {}, textContent: "" }); }
  append(...kids) { this.kids.push(...kids); }
  setAttribute() {}
  addEventListener(name, fn) { this.on[name] = fn; }
  querySelector(tag) { return this.kids.find((k) => k.tag === tag) || null; }
  remove() {}
}

test("holding Enter on a key row does not choose Enter", async () => {
  const { mountSettings } = await import("../src/settings.js");
  const win = new Map();
  globalThis.document = { createElement: (tag) => new Node(tag) };
  globalThis.window = { addEventListener: (n, fn) => win.set(n, fn), removeEventListener: (n) => win.delete(n) };
  try {
    P.resetKeys();
    const page = new Node("div");
    const undo = mountSettings(page);
    const all = (n) => [n, ...n.kids.flatMap(all)];
    const lamps = all(page).find((n) => n.className === "key-row" && n.kids[0].textContent === "Lamps");
    const press = (code, repeat) => {
      let stopped = false;
      win.get("keydown")({ code, repeat, preventDefault() {}, stopImmediatePropagation() { stopped = true; } });
      return stopped;
    };
    lamps.on.click();
    assert.ok(press("Enter", true), "the held key still goes no further");
    assert.equal(P.keyFor("lights"), "F");
    press("KeyL", false);
    assert.equal(P.keyFor("lights"), "L");
    undo();
  } finally {
    P.resetKeys();
    delete globalThis.document;
    delete globalThis.window;
  }
});
