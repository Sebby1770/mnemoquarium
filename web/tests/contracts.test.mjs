/* Paid work. A slip nobody could ever finish would sit on the board for ever,
   so every kind is written for every casing and then played to the end. */
import "./browser-modules.mjs";
import assert from "node:assert/strict";
import test from "node:test";

const C = await import("../src/contracts.js");
const { Board } = await import("../src/board.js");
const { Bus } = await import("../src/bus.js");
const { Ecology } = await import("../src/ecology.js");
const { UPGRADES } = await import("../src/config.js");
const { computeStats } = await import("../src/progression.js");
const save = await import("../src/save.js");

const RATINGS = UPGRADES.find((u) => u.id === "pressure").values;

/* Just enough of a game for the board to hang on. */
function port(tier = 0, saved = null) {
  const phrase = "forgotten kiosk under neon rain";
  const profile = saved || save.newProfile(phrase, 7);
  profile.upgrades.pressure = tier;
  const game = {
    seed: 7, phrase, profile, bus: new Bus(), mode: "station", said: [], paid: [], stats: computeStats(profile.upgrades),
    ecology: new Ecology(phrase, 7),
    landmarks: { all: [{ found: false, depth: 60 }, { found: false, depth: 900 }] },
    sub: { docked: true, depth: 30, speed: 0, lightsOn: false },
    toast: (t) => game.said.push(t), log: (t) => game.said.push(t),
    addCredits: (n) => { profile.credits += n; game.paid.push(n); },
  };
  game.board = new Board(game);
  return game;
}

/* Put one particular slip on the board and take it. */
function hand(game, slip) {
  game.board.slips[0] = { target: null, need: 1, mark: 0, fee: 100, note: 0, taken: 0, progress: 0, ...slip };
  game.board.take(0);
  return game.board.slips[0];
}
function swim(game, depth, metres, lamps = false) {
  game.mode = "dive";
  Object.assign(game.sub, { docked: false, depth, speed: 10, lightsOn: lamps });
  for (let i = 0; i < metres; i += 1) game.board.update(0.1);
}
function home(game) {
  game.mode = "base";
  game.sub.docked = true;
  game.bus.emit("station:dock", {});
}

test("three different jobs, all of them possible, for every casing", () => {
  const met = new Set();
  RATINGS.forEach((rating, tier) => {
    for (let serial = 0; serial < 120; serial += 1) {
      const game = port(tier);
      const ctx = game.board.context();
      for (const s of ctx.species) s.seen = serial % 2 === 1;
      const slips = [];
      for (let i = 0; i < C.SLOTS; i += 1) slips.push(C.writeSlip(7, serial * 3 + i, ctx, slips));
      assert.equal(new Set(slips.map((s) => s.kind)).size, C.SLOTS, "no two alike");
      for (const s of slips) {
        met.add(s.kind);
        assert.ok(C.readable(s, game.board.names), JSON.stringify(s));
        assert.ok(s.fee >= 20 && s.fee % 10 === 0 && Number.isInteger(s.need));
        if (s.kind === "depth" || s.kind === "dark") assert.ok(s.mark < rating && s.mark <= 1500, `${s.kind} at ${s.mark} with a ${rating} m casing`);
        if (s.kind === "bring") assert.ok(ctx.species[s.target].seen && ctx.species[s.target].top < rating);
        const say = C.wording(s, game.board.names);
        assert.ok(!/undefined|null|NaN/.test(Object.values(say).join(" ")), say.title);
      }
      if (serial > 20 && tier) break;
    }
  });
  assert.deepEqual([...met].sort(), [...C.KINDS].sort(), "every kind turns up");
});

test("the fee grows with the boat", () => {
  const mean = (tier) => {
    const ctx = port(tier).board.context();
    let sum = 0;
    for (let i = 0; i < 60; i += 1) sum += C.writeSlip(7, i, ctx).fee;
    return sum / 60;
  };
  const fees = RATINGS.map((_, tier) => mean(tier));
  for (let i = 1; i < fees.length; i += 1) assert.ok(fees[i] > fees[i - 1], fees.join(" "));
});

test("a job counts nothing until it is taken", () => {
  const game = port();
  game.board.slips[0] = { kind: "cull", target: "shark", need: 1, mark: 0, fee: 50, note: 0, taken: 0, progress: 0 };
  game.bus.emit("creature:killed", { creature: { type: { id: "shark" } } });
  assert.equal(game.board.slips[0].progress, 0);
  assert.equal(game.paid.length, 0);
});

test("fish count when they are sold, trophies do not, and the Hull pays once", () => {
  const game = port();
  hand(game, { kind: "bring", target: 2, need: 2 });
  const fish = (speciesIndex) => ({ speciesIndex, value: 12, kind: "specimen" });
  game.bus.emit("economy:sold", { goods: [fish(2), fish(1), { kind: "trophy", speciesIndex: 2, value: 90 }] });
  assert.equal(game.board.slips[0].progress, 1);
  game.bus.emit("economy:sold", { goods: [fish(2), fish(2)] });
  assert.deepEqual(game.paid, [100]);
  assert.notEqual(game.board.slips[0], null, "a new slip goes up in its place");
  assert.equal(game.board.slips[0].taken, 0);
  game.bus.emit("economy:sold", { goods: [fish(2)] });
  assert.deepEqual(game.paid, [100]);
});

test("a reading only counts if you come home with it", () => {
  const game = port(1);
  const slip = hand(game, { kind: "depth", mark: 200 });
  swim(game, 150, 5);
  assert.equal(slip.progress, 0);
  swim(game, 210, 5);
  assert.equal(slip.progress, 0.5);
  game.bus.emit("sub:destroyed", {});
  home(game);
  assert.deepEqual(game.paid, [], "a lost boat brings nothing back");
  swim(game, 210, 5);
  home(game);
  assert.deepEqual(game.paid, [100]);
});

test("the dark run starts again if the lamps come on", () => {
  const game = port(1);
  const slip = hand(game, { kind: "dark", mark: 120, need: 300 });
  swim(game, 130, 200);
  assert.ok(slip.progress > 190 && slip.progress <= 201);
  swim(game, 130, 1, true);
  assert.equal(slip.progress, 0);
  swim(game, 130, 200);
  swim(game, 100, 1);
  assert.equal(slip.progress, 0, "and if you come up");
  swim(game, 130, 310);
  assert.equal(slip.progress, 300);
  assert.deepEqual(game.paid, [], "not until you are back");
  home(game);
  assert.deepEqual(game.paid, [100]);
});

test("a photograph has to have the thing in it", () => {
  const game = port();
  const slip = hand(game, { kind: "photo", target: "turtle" });
  game.sub.docked = false;
  game.bus.emit("photo:taken", { subjects: ["jelly"] });
  assert.equal(slip.progress, 0);
  game.bus.emit("photo:taken", { subjects: ["jelly", "turtle"] });
  assert.equal(slip.progress, 1);
});

test("slips you left are changed after a real dive, the ones you took are kept", () => {
  const game = port();
  const mine = game.board.slips[1];
  game.board.take(1);
  const before = [...game.board.slips];
  home(game);
  assert.deepEqual(game.board.slips, before, "docking twice does not reshuffle the board");
  game.profile.stats.time += 600;
  home(game);
  assert.equal(game.board.slips[1], mine);
  assert.notEqual(game.board.slips[0], before[0]);
  assert.ok(game.board.handBack(1) && game.board.slips[1] === null);
  home(game);
  assert.ok(game.board.slips[1], "the pin is filled when you have been out");
});

test("the board survives a save, and nonsense in one does not reach it", () => {
  const game = port(2);
  hand(game, { kind: "dark", mark: 260, need: 400, progress: 0 }).progress = 123.5;
  const back = save.migrate(JSON.parse(JSON.stringify(game.profile)));
  assert.deepEqual(back.board, JSON.parse(JSON.stringify(game.profile.board)));
  assert.equal(port(2, back).board.slips[0].progress, 123.5);

  const bad = JSON.parse(JSON.stringify(game.profile));
  bad.board = { slips: [{ kind: "<b>", fee: 9e9 }, { kind: "bring", target: 99, need: 2, fee: 50 }, { kind: "steal", fee: 5 }, {}, {}], serial: "x" };
  const again = port(2, save.migrate(bad));
  assert.equal(again.board.slips.length, 3);
  for (const s of again.board.slips) assert.ok(C.readable(s, again.board.names) && s.fee <= 20000);
  const old = JSON.parse(JSON.stringify(game.profile));
  delete old.board;
  assert.equal(port(2, save.migrate(old)).board.slips.length, 3, "a save from before the board gets one");
});

test("slips nobody takes are changed by many short trips as well as one long one", () => {
  const game = port();
  const before = [...game.board.slips];
  for (let i = 0; i < 5; i += 1) {
    game.profile.stats.time += 100;
    home(game);
  }
  for (const slip of before) assert.ok(!game.board.slips.includes(slip), "still up after 500 s under way");
});

test("a finished job is paid however you got home, and a reading only if you brought it", () => {
  const towed = port(1);
  hand(towed, { kind: "survey" });
  swim(towed, 60, 1);
  towed.bus.emit("landmark:found", {});
  assert.deepEqual(towed.paid, [], "not out there");
  towed.sub.docked = true;
  towed.board.home(true);
  assert.deepEqual(towed.paid, [100]);

  const surfaced = port(1);
  const slip = hand(surfaced, { kind: "depth", mark: 200 });
  swim(surfaced, 210, 5);
  assert.equal(slip.progress, 0.5);
  surfaced.sub.docked = true;
  surfaced.board.home(true);
  home(surfaced);
  assert.deepEqual(surfaced.paid, [], "giving up the dive gives up the reading");
  assert.equal(slip.progress, 0);
});

test("handing back a finished job takes the money for it", () => {
  const game = port();
  hand(game, { kind: "survey" }).progress = 1;
  game.board.handBack(0);
  assert.deepEqual(game.paid, [100]);
});
