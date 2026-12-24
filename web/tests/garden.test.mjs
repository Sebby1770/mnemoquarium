// 2.0 "The Remembering": the living floor and the schools, as far as they can
// be held to their promises without a GPU.
import assert from "node:assert/strict";
import test from "node:test";
import "./browser-modules.mjs";

const { GARDEN, GARDEN_KINDS, suits, lushness, lightAt } = await import("../src/garden.js");
const { SCHOOLS } = await import("../src/swarm.js");
const { part, mergeParts, ribbon } = await import("../src/sprig.js");
const { SEA } = await import("../src/config.js");
const { makeRng } = await import("../src/util.js");
const THREE = await import("three");

const KINDS = Object.entries(GARDEN_KINDS);
const depths = [];
for (let d = 20; d <= SEA.maxDepth; d += 10) depths.push(d);

test("no depth is bare: something grows on every metre of the way down", () => {
  for (const d of depths) {
    const plants = KINDS.reduce((sum, [, k]) => sum + suits(k, d) * ((k.per[0] + k.per[1]) / 2), 0);
    assert.ok(plants >= 9, `${d} m grows ${plants.toFixed(1)} plants to a cell`);
  }
});

test("below the daylight something in reach always keeps its own light", () => {
  for (const d of depths.filter((m) => m >= 220)) {
    const lit = KINDS.reduce((sum, [, k]) => sum + suits(k, d) * k.light * ((k.per[0] + k.per[1]) / 2), 0);
    assert.ok(lit >= 12, `${d} m gives off ${lit.toFixed(1)}`);
  }
});

test("every plant is a plant: ordered depths, sane sizes, a shape to draw", () => {
  for (const [id, k] of KINDS) {
    const [a, b, c, e] = k.depth;
    assert.ok(a < b && b <= c && c < e, `${id} grows out of order`);
    assert.ok(k.per[0] <= k.per[1] && k.size[0] < k.size[1], `${id} has its ranges backwards`);
    assert.ok(k.shapes >= 1 && k.cling > 0 && k.cling < 1, `${id} cannot stand`);
    assert.equal(suits(k, a), 0);
    assert.equal(suits(k, e), 0);
    assert.equal(suits(k, (b + c) / 2), 1);
    for (const d of depths) assert.ok(suits(k, d) >= 0 && suits(k, d) <= 1);
  }
});

test("the garden is meadows and bare silt, the same ones every visit", () => {
  let bare = 0;
  let thick = 0;
  let n = 0;
  for (let x = -1500; x <= 1500; x += 75) {
    for (let z = -1500; z <= 1500; z += 75) {
      const v = lushness(9001, x, z);
      assert.equal(v, lushness(9001, x, z));
      assert.ok(v >= 0 && v <= 1);
      if (v < 0.2) bare += 1;
      if (v > 0.8) thick += 1;
      n += 1;
    }
  }
  assert.ok(bare / n > 0.05, "nowhere is bare, which is a lawn");
  assert.ok(thick / n > 0.15, "nowhere is thick, which is a desert");
  assert.notEqual(lushness(9001, 300, 40), lushness(9002, 300, 40));
});

test("a plant's colour comes from the phrase and suits the band", () => {
  const draw = (depth) => {
    const rng = makeRng(77, "plant", depth);
    return Array.from({ length: 40 }, () => lightAt(depth, rng));
  };
  for (const d of [0, 100, 430, 900, 1600]) {
    assert.deepEqual(draw(d), draw(d));
    for (const hex of draw(d)) assert.ok(Number.isInteger(hex) && hex > 0 && hex <= 0xffffff);
  }
  // The last band is violet more often than anything above it is.
  const warm = (d) => draw(d).filter((hex) => ((hex >> 16) & 255) > ((hex >> 8) & 255)).length;
  assert.ok(warm(1600) > warm(430));
});

test("there is a school to meet at every depth", () => {
  for (const d of depths) {
    const near = Object.values(SCHOOLS).filter((s) => d >= s.depth[0] && d <= s.depth[1]);
    assert.ok(near.length >= 1, `${d} m has no small fish`);
  }
  // Only what lives in the dark needs a light of its own.
  for (const [id, s] of Object.entries(SCHOOLS)) {
    if (s.depth[0] >= 200) assert.ok(s.light, `${id} would be invisible`);
    assert.ok(s.line && s.line === s.line.toLowerCase(), `${id} speaks out of voice`);
  }
});

test("merged plant parts keep every vertex's light, bend and shyness", () => {
  const stalk = part(new THREE.CylinderGeometry(0.02, 0.03, 1, 5, 2).translate(0, 0.5, 0), {
    low: 0x102030, high: 0x405060, glow: 0.2, bend: (x, y) => y,
  });
  const line = [[0, 0, 0], [0.1, 0.5, 0], [0.3, 0.9, 0]].map((p) => new THREE.Vector3(...p));
  const leaf = part(ribbon(line, 0.1, 0.2, 0), {
    low: 0x203040, high: 0x90c0d0, glow: 1, bend: 1, shy: 1,
  });
  const whole = mergeParts([stalk, leaf]);
  const count = whole.attributes.position.count;
  for (const name of ["position", "normal", "color", "aPart"]) {
    assert.equal(whole.attributes[name].count, count, name);
    for (const v of whole.attributes[name].array) assert.ok(Number.isFinite(v), `${name} is not finite`);
  }
  assert.ok(whole.index, "merged plants must share vertices");
  for (const i of whole.index.array) assert.ok(i < count);
  const glows = whole.attributes.aPart.array.filter((_, i) => i % whole.attributes.aPart.itemSize === 0);
  assert.ok(Math.min(...glows) < 0.3 && Math.max(...glows) > 0.9);
});

test("the light laid on the seabed reaches past the plants that cast it", () => {
  assert.ok(GARDEN.span / 2 >= GARDEN.cell * (GARDEN.reach - 0.5));
});
