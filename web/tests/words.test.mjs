/* The words, the door and the floor they lie on. Every phrase anybody types
   has to be a sea that can be finished, so the promises are checked over a good
   many of them and not only the one on the menu. */
import "./browser-modules.mjs";
import assert from "node:assert/strict";
import test from "node:test";

const { Ecology } = await import("../src/ecology.js");
const { Seabed } = await import("../src/seabed.js");
const { fnv } = await import("../src/mnemo.js");
const { SEA } = await import("../src/config.js");
const W = await import("../src/words.js");
const { WORDS } = W;

const SEAS = [
  "forgotten kiosk under neon rain", "silence", "salt", "my grandmother's kitchen",
  "one two three four five six seven eight nine ten", "forgotten kiosk under cellophane rain",
  "paper lantern snow", "радио", "glass bird, winter station", "the of a", "rust orchard key letter",
  "platform nine at night", "a", "blue door blue door", "slow static on the radio in the hall",
];

function sea(phrase) {
  const seed = fnv(["mnemoquarium-deep", phrase]);
  const ecology = new Ecology(phrase, seed);
  const seabed = new Seabed(seed);
  return { phrase, seed, ecology, seabed, ...W.layOut(seed, ecology.species, seabed) };
}
const seas = SEAS.map(sea);
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

test("every word of every sea lies in the band its fish came from, on its own", () => {
  for (const { phrase, ecology, words } of seas) {
    assert.equal(words.length, ecology.species.length, phrase);
    words.forEach((w, i) => {
      const { zone, word } = ecology.species[i];
      assert.equal(w.word, word);
      assert.ok(w.floor >= zone.top && w.floor <= zone.bottom + 30, `${phrase}: "${word}" at ${w.floor} is outside ${zone.top}-${zone.bottom}`);
      assert.ok(w.depth <= 1500 && w.depth >= 6 && w.y === -w.depth, `${phrase}: "${word}" cannot be reached`);
      assert.ok(flat(w, { x: SEA.stationPos[0], z: SEA.stationPos[2] }) >= 170, `${phrase}: "${word}" fell on the Hull`);
      for (const other of words.slice(0, i)) assert.ok(flat(w, other) >= WORDS.apart, `${phrase}: "${word}" lies on "${other.word}"`);
    });
  }
});

test("the door is deep, inside the last casing, and short of the rim", () => {
  for (const { phrase, words, door } of seas) {
    assert.ok(door.depth > 1250 && door.depth <= 1600, `${phrase}: the door is at ${door.depth}`);
    assert.ok(Math.hypot(door.x, door.z) < SEA.worldRadius * 0.82, `${phrase}: the current would turn you back from it`);
    for (const w of words) assert.ok(flat(w, door) > 150, `${phrase}: "${w.word}" is on the doorstep`);
  }
});

test("the door stands on level ground with nothing between it and you", () => {
  for (const { phrase, seabed, door } of seas) {
    const at = (ahead, aside) => seabed.height(
      door.x + Math.sin(door.yaw) * ahead + Math.cos(door.yaw) * aside,
      door.z + Math.cos(door.yaw) * ahead - Math.sin(door.yaw) * aside,
    );
    for (const aside of [-6, 0, 6]) {
      for (const ahead of [-3, 0, 5]) assert.ok(Math.abs(at(ahead, aside) + door.depth) < 1.2, `${phrase}: uneven at ${ahead},${aside}`);
      for (const ahead of [12, 24, 36]) assert.ok(at(ahead, aside) + door.depth < 1.2, `${phrase}: ground in the way ${ahead} m out`);
    }
    assert.ok(seabed.kept(door.x, door.z) && !seabed.kept(door.x + 60, door.z + 60));
    assert.ok(flat(seabed.clearOf(door.x + 3, door.z, 150), door) > 149);
  }
});

test("levelling the doorstep leaves the rest of the floor alone", () => {
  const { seed, seabed, door } = seas[0];
  const untouched = new Seabed(seed);
  let near = 0;
  for (let i = 0; i < 400; i += 1) {
    const a = i * 2.4;
    const r = 82 + i * 9;
    assert.equal(seabed.height(door.x + Math.cos(a) * r, door.z + Math.sin(a) * r), untouched.height(door.x + Math.cos(a) * r, door.z + Math.sin(a) * r));
    near += Math.abs(seabed.height(door.x + Math.cos(a) * 6, door.z + Math.sin(a) * 6) - untouched.height(door.x + Math.cos(a) * 6, door.z + Math.sin(a) * 6));
  }
  assert.ok(near > 1, "it did level something");
});

test("the same phrase always loses its words in the same places", () => {
  const again = sea(SEAS[0]);
  assert.deepEqual(again.words, seas[0].words);
  assert.deepEqual(again.door, seas[0].door);
  assert.notDeepEqual(seas[0].words, seas[5].words);
});

test("only what is lost answers a ping, nearest first and sooner", () => {
  const { words } = seas[0];
  const from = { x: words[0].x + 30, y: words[0].y, z: words[0].z };
  const back = W.answers(words, [], from);
  assert.equal(back[0].word, words[0]);
  for (let i = 1; i < back.length; i += 1) {
    assert.ok(back[i].distance >= back[i - 1].distance && back[i].delay >= back[i - 1].delay && back[i].strength <= back[i - 1].strength);
    assert.ok(back[i].distance <= WORDS.hear);
  }
  assert.ok(!W.answers(words, [0], from).some((a) => a.word === words[0]), "a word you have does not call out");
  assert.deepEqual(W.answers(words, [], { x: 90000, y: 0, z: 0 }), []);
});

test("a word wants the dark and a still boat, and takes back what it gave", () => {
  const good = { distance: 12, lamps: false, speed: 0.5 };
  assert.equal(W.advice({ ...good, distance: 60 }), "closer");
  assert.equal(W.advice({ ...good, lamps: true, speed: 20 }), "lamps");
  assert.equal(W.advice({ ...good, speed: 9 }), "still");
  assert.equal(W.advice(good), "listen");

  let form = 0;
  let seconds = 0;
  while (form < 1 && seconds < 60) { form = W.coax(form, 0.1, good); seconds += 0.1; }
  assert.ok(seconds >= WORDS.hold - 0.2 && seconds < WORDS.hold + 1, `it took ${seconds} s`);
  for (const spoil of [{ lamps: true }, { speed: 9 }, { distance: 70 }]) {
    const after = W.coax(0.5, 0.5, { ...good, ...spoil });
    assert.ok(after < 0.5 && after > 0.3, "it backs off, and not all at once");
  }
  assert.equal(W.coax(0, 1, { ...good, lamps: true }), 0);
});

test("the goal is a word you have heard, and never one past your casing", () => {
  const words = [
    { index: 0, x: 100, z: 0, depth: 60 }, { index: 1, x: 900, z: 0, depth: 100 }, { index: 2, x: 10, z: 0, depth: 900 },
  ];
  const from = { x: 0, z: 0 };
  assert.equal(W.nextWord(words, [], [], from, 140).index, 0);
  assert.equal(W.nextWord(words, [], [1], from, 140).index, 1);
  assert.equal(W.nextWord(words, [0, 1], [2], from, 140), null);
  assert.equal(W.nextWord(words, [0, 1], [], from, 1050).index, 2);
});

test("the phrase keeps the shape it was typed in, with holes", () => {
  const show = (phrase, found) => {
    const { species } = new Ecology(phrase, 7);
    const whole = W.joinParts(W.phraseParts(phrase, species, species.map((sp) => sp.index)));
    assert.equal(whole, phrase.split(/\s+/).filter(Boolean).join(" "), "found in full it is what was typed");
    return W.phraseSoFar(phrase, species, found);
  };
  assert.equal(show("Rain-soaked Streets don't sleep!", [1, 3]), "·····soaked ······· don't ······");
  assert.equal(show("the cat and the dog", [0]), "the ··· ··· the ···");
  assert.equal(show("one two three four five six seven eight nine", []).endsWith("nine"), true, "a ninth word was never lost");
  assert.equal(show("забытый киоск", []), "······· ·····");
  assert.equal(show("забытый киоск", [0]), "забытый киоск");
  assert.equal(show("yes — but", [0]), "yes — ···");
});

test("a long phrase is broken into lines and loses nothing", () => {
  const long = "a very long thing to have said out loud in the dark to nobody at all while the rain came down";
  const lines = W.wrapPhrase(long);
  assert.ok(lines.length > 1 && lines.length < 7);
  assert.equal(lines.join(" "), long);
  assert.deepEqual(W.wrapPhrase(""), [""]);
  assert.deepEqual(W.wrapPhrase("x".repeat(200)), ["x".repeat(200)]);
});

test("there is always a line for the word, and the last one mentions the door", () => {
  for (let total = 1; total <= 8; total += 1) {
    for (let nth = 1; nth <= total; nth += 1) {
      const line = W.lineFor("salt", nth, total);
      assert.ok(line.startsWith('"salt".') && !line.includes("undefined"));
      assert.equal(/a door is open/.test(line), nth === total);
    }
  }
  assert.ok(W.wordFee(900) > W.wordFee(100) && W.wordFee(0) > 0);
});

test("outlook faces the open side", () => {
  // A wall to the north of the origin, open water everywhere else.
  const wall = (x, z) => (z < -12 ? 40 : 0);
  const { yaw, blocked, rough } = W.outlook(wall, 0, 0);
  assert.equal(blocked, 0);
  assert.equal(rough, 0);
  assert.ok(Math.cos(yaw) > -0.3, "it does not face the wall");
});
