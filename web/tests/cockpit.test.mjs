/* The window, the scope and the ladder: the parts of the cockpit that are
   arithmetic, and that would be miserable to notice by eye. */

import "./browser-modules.mjs";

import assert from "node:assert/strict";
import test from "node:test";

const { Canopy, windowOutline, outwards, fractures, crackLevel } = await import("../src/canopy.js");
const THREE = await import("three");
const { dialAt, rangeAt, reliefAt, heard } = await import("../src/scope.js");
const { ladderAt } = await import("../src/ladder.js");
const { makeRng } = await import("../src/util.js");
const { ZONES } = await import("../src/config.js");

const RIM = 40;

/* What HUD.blocks() hands over for the layout in styles.css. */
function plan(w, h) {
  const bar = Math.min(400, w * 0.4) + 214 + 84 + 16;
  const dial = h <= 640 ? 52 : 62;
  return {
    w,
    h,
    hood: { x0: w / 2 - bar / 2 - 24, x1: w / 2 + bar / 2 + 24, y: 64 },
    left: { x: 18 + Math.min(w * 0.26, 240) + 30, y: h - 118 },
    right: { x: w - 18 - 238 - 16, y: h - 130 },
    deck: h - 91,
    scope: { x: w / 2, y: h - 12 - dial, r: dial + 14 },
  };
}

const SCREENS = [[980, 540], [980, 720], [1024, 640], [1024, 768], [1280, 720], [1366, 768],
  [1440, 900], [1920, 1080], [2560, 1080], [2560, 1440], [3440, 1440]];

const crosses = (a, b, c, d) => {
  const side = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);
};

function selfCrossings(line) {
  const n = line.length;
  let count = 0;
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 2; j < n; j += 1) {
      if (i === 0 && j === n - 1) continue;
      if (crosses(line[i], line[(i + 1) % n], line[j], line[(j + 1) % n])) count += 1;
    }
  }
  return count;
}

test("the window is one clean loop on every screen, and stays on it", () => {
  for (const [w, h] of SCREENS) {
    const line = windowOutline(plan(w, h));
    assert.equal(selfCrossings(line), 0, `${w}x${h} crosses itself`);
    for (const [x, y] of line) {
      assert.ok(x >= 0 && x <= w && y >= 0 && y <= h, `${w}x${h}: ${x},${y} is off the screen`);
    }
    // Clockwise on a screen whose y runs down: the winding the frame is built on.
    let area = 0;
    line.forEach(([x, y], i) => {
      const [nx, ny] = line[(i + 1) % line.length];
      area += x * ny - nx * y;
    });
    assert.ok(area > 0, `${w}x${h} is wound the wrong way`);
  }
});

test("the moulding round the window never folds over itself", () => {
  for (const [w, h] of SCREENS) {
    const line = windowOutline(plan(w, h));
    const out = outwards(line);
    const rim = line.map(([x, y], i) => [x + out[i][0] * RIM, y + out[i][1] * RIM]);
    line.forEach((p, i) => {
      const j = (i + 1) % line.length;
      const dot = (line[j][0] - p[0]) * (rim[j][0] - rim[i][0]) + (line[j][1] - p[1]) * (rim[j][1] - rim[i][1]);
      assert.ok(dot > 0, `${w}x${h} folds near ${p.map(Math.round)}`);
    });
  }
});

test("the frame keeps clear of the middle of the view, and of what is bolted to it", () => {
  for (const [w, h] of SCREENS) {
    const p = plan(w, h);
    const line = windowOutline(p);
    for (const [x, y] of line) {
      const dx = (x - w / 2) / (w * 0.4);
      const dy = (y - h * 0.46) / (h * 0.3);
      assert.ok(dx * dx + dy * dy > 1, `${w}x${h}: the frame is in the way at ${x | 0},${y | 0}`);
    }
    // The glass ends above the gauges, the instruments and the scope.
    const lowest = (from, to) => Math.max(...line.filter(([x, y]) => x >= from && x <= to && y > h / 2).map(([, y]) => y));
    assert.ok(lowest(60, p.left.x - 40) <= p.left.y + 3, `${w}x${h} glass behind the gauges`);
    assert.ok(lowest(p.right.x + 40, w - 60) <= p.right.y + 3, `${w}x${h} glass behind the instruments`);
    assert.ok(lowest(w / 2 - 20, w / 2 + 20) <= p.scope.y - p.scope.r + 4, `${w}x${h} glass behind the scope`);
  }
});

test("with nothing to build round, the window is a plain one", () => {
  for (const [w, h] of [[390, 844], [844, 390], [1280, 720]]) {
    const line = windowOutline({ w, h });
    assert.equal(selfCrossings(line), 0);
    const xs = line.map((p) => p[0]);
    const ys = line.map((p) => p[1]);
    assert.ok(Math.max(...xs) - Math.min(...xs) > w * 0.95);
    assert.ok(Math.max(...ys) - Math.min(...ys) > h * 0.93);
  }
});

test("glass only ever gets worse as the hull goes", () => {
  assert.equal(crackLevel(1), 0);
  assert.equal(crackLevel(0.71), 0);
  assert.equal(crackLevel(0), 4);
  let last = 0;
  for (let hull = 1; hull >= 0; hull -= 0.01) {
    const level = crackLevel(hull);
    assert.ok(level >= last - 1e-9, `mended itself at ${hull.toFixed(2)}`);
    last = level;
  }
});

test("fractures open in order, the same way each time, and never cross the aim", () => {
  const [w, h] = [1280, 720];
  const line = windowOutline(plan(w, h));
  const cut = () => fractures(makeRng(77, "glass"), line, outwards(line), { w, h });
  const segments = cut();
  assert.ok(segments.length > 60 && segments.length < 4000, `${segments.length} segments`);
  assert.deepEqual(cut(), segments);
  segments.forEach((s, i) => {
    if (i) assert.ok(s.born >= segments[i - 1].born);
    const dx = (s.x - w / 2) / (w / 2);
    const dy = (s.y - h / 2) / (h / 2);
    assert.ok(dx * dx + dy * dy >= 0.3, "a crack in front of the reticle");
  });
});

test("the dial gives most of its glass to the near water, and can be read back", () => {
  assert.equal(dialAt(0, 140), 0);
  assert.equal(dialAt(140, 140), 1);
  assert.equal(dialAt(900, 140), 1);
  assert.ok(dialAt(35, 140) > 0.4, "a quarter of the range should reach nearly half way out");
  for (const t of [0.1, 0.35, 0.6, 0.95]) {
    assert.ok(Math.abs(dialAt(rangeAt(t, 420), 420) - t) < 1e-9);
  }
});

test("ground level with the boat reads as a wall, and ground far below fades", () => {
  assert.ok(reliefAt(40) > 0.9);
  assert.ok(reliefAt(0) > 0);
  assert.ok(reliefAt(-8) > 0);
  assert.ok(reliefAt(-20) < 0);
  assert.ok(Math.abs(reliefAt(-20)) > Math.abs(reliefAt(-90)));
  assert.ok(reliefAt(-900) < 0, "even the deepest floor is still a mark");
});

test("hunters are heard before they are seen, and louder once they have noticed", () => {
  assert.ok(heard(10, false) > heard(90, false));
  assert.equal(heard(400, false), 0);
  assert.equal(heard(400, true), 0);
  assert.ok(heard(120, true) > heard(120, false));
});

test("every band has room on the ladder, and it only goes down", () => {
  assert.equal(ladderAt(0), 0);
  assert.equal(ladderAt(ZONES[ZONES.length - 1].bottom), 1);
  for (const zone of ZONES) {
    const share = ladderAt(zone.bottom) - ladderAt(zone.top);
    assert.ok(share > 0.1, `${zone.id} is only ${(share * 100).toFixed(1)}% of the ladder`);
  }
});

test("the lamps stop down for a wall in front of them, and only for that", async () => {
  const { lampPower } = await import("../src/sub.js");
  for (const range of [34, 52, 74, 100, 132]) {
    assert.equal(lampPower(range, Infinity), range * 0.85, "open water gets all there is");
    assert.ok(lampPower(range, 3) / 3 <= 4.01, "nothing near is lit harder than this");
    assert.ok(lampPower(range, 0) > 0, "they never go out");
    assert.ok(lampPower(range, 12) >= lampPower(range, 6));
  }
  assert.equal(lampPower(34, 9), 34 * 0.85, "the first lamps only notice what is very close");
});

test("the frame fills the same screen at every field of view, whenever it was cut", () => {
  const [w, h] = [1280, 720];
  const canopy = new Canopy({ seed: 77 });
  const camera = new THREE.PerspectiveCamera(78, w / h, 0.1, 100);
  // How far up the screen the first point of the glass is drawn, 1 being the top.
  const drawn = () => {
    const at = canopy.frame.geometry.attributes.position;
    return (at.getY(0) * canopy.group.scale.y) / -at.getZ(0) / Math.tan((camera.fov * Math.PI) / 360);
  };
  canopy.layout(camera, w, h, plan(w, h));
  const right = drawn();
  for (const fov of [100, 62, 91, 78]) {
    camera.fov = fov;
    canopy.layout(camera, w, h, plan(w, h));     // the slider, or a pause in a boost
    assert.ok(Math.abs(drawn() - right) < 1e-6, `at ${fov} degrees it is drawn at ${drawn().toFixed(3)}, not ${right.toFixed(3)}`);
  }
  camera.fov = 90;
  canopy.fit(camera);
  assert.ok(Math.abs(drawn() - right) < 1e-6, "and while a boost widens the view");
  canopy.dispose();
});
