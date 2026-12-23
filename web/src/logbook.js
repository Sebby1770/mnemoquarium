/* The logbook: keeps the goal chain moving and says so when a step is done.
 *
 * goals.js decides what the steps are and what to say about them; this is
 * the part that lives in the running game. It re-reads the chain a few times
 * a second rather than trusting the order bus listeners happen to fire in —
 * the fish:captured that finishes the first step is the same event game.js
 * uses to record the discovery, and there is no promise about who hears it
 * first. Checking the chain costs nothing, so polling is the honest choice.
 *
 * It also answers objective() for the HUD's line, the compass marker and the
 * Hull's choice of which terminal to face you toward. */

import { upgradeCost } from "./progression.js";
import { rumourCentre } from "./nav.js";
import { nearestFloor } from "./seabed.js";
import {
  CHAIN, DONE_LINES, FIRST_DESCENT_FEE, STAMPS, STAMP_LABELS,
  coaxing, currentStep, objectiveFor, plateBonus, recordCatch, researchGoal, stampsFor, stepIndex,
} from "./goals.js";

const CHECK_EVERY = 0.25;         // seconds between chain checks
const KELP_DEPTH = 100;           // a little past the band's top, so you arrive in it
const KELP_BEARINGS = 32;
const KELP_STEP = 20;             // metres between samples along each bearing
const KELP_REACH = 1600;
const RUMOUR_SLACK = 80;          // how far past the rating a landmark may lie and still be a goal
/* A little past the top of each band, so the marker is somewhere you arrive in it. */
const BAND_FLOOR = { twilight: 252, midnight: 535, abyss: 1000 };

export class Logbook {
  constructor(game) {
    this.game = game;
    this.timer = 0;
    this.kelp = undefined;        // lazily found: the nearest floor deep enough to count
    // Where this sea's words fell, which the chain cannot know from the save.
    this.sea = game.story ? game.story.sea : null;
    this.index = stepIndex(game.profile, this.sea);
    /* What was already true when this sea was opened. A step is announced
       the moment its own condition becomes true, whatever order that is in —
       a player can reach 90 m long before buying the casing, and the kelp's
       "first descent" belongs to the moment they arrive, not to the drydock
       counter afterwards. Veterans loading an old save hear nothing. */
    this.done = new Set();
    if (game.profile && game.profile.stats) {
      for (const step of CHAIN) if (step.done(game.profile, this.sea)) this.done.add(step.id);
    }
    this._target = { x: 0, z: 0 };
    this._sub = { x: 0, z: 0, depth: 0 };
    this._station = { x: 0, z: 0 };
    this._rumour = { x: 0, z: 0, name: "", depth: 0 };
    if (game.profile && game.profile.log) game.profile.log.chain = this.index;
    this.offCatch = game.bus && game.bus.on ? game.bus.on("fish:captured", (e) => this.onCatch(e && e.item)) : null;
  }

  /* Every catch is folded into its species' codex entry; a new stamp is said
     out loud, and the last stamp on a plate pays for the whole plate. */
  onCatch(item) {
    const game = this.game;
    const profile = game.profile;
    if (!item || item.kind === "trophy" || !profile) return;
    const index = Number(item.speciesIndex);
    const species = game.ecology && game.ecology.species ? game.ecology.species[index] : null;
    if (!species) return;
    const log = profile.log || (profile.log = { taught: [], chain: 0, codex: {} });
    const codex = log.codex || (log.codex = {});
    const before = stampsFor(codex[index], species);
    const entry = recordCatch(codex[index], item);
    codex[index] = entry;
    const after = stampsFor(entry, species);
    const fresh = STAMPS.filter((id) => after[id] && !before[id] && id !== "caught");
    for (const id of fresh) game.log(`codex · ${species.name}: ${STAMP_LABELS[id]}.`, "good");
    if (!entry.p && STAMPS.every((id) => after[id])) {
      entry.p = 1;
      const bonus = plateBonus(species);
      game.toast(`a full plate · ${species.name}`);
      game.log(`every stamp on ${species.name}. the Hull pays ${bonus} for the full plate.`, "lore");
      if (game.addCredits) game.addCredits(bonus, "full plate");
      game.bus.emit("codex:plate", { speciesIndex: index });
    }
    if (fresh.length && game.persist) game.persist();
  }

  update(dt) {
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = CHECK_EVERY;
    const profile = this.game.profile;
    if (!profile || !profile.stats) return;
    let changed = false;
    for (const step of CHAIN) {
      if (this.done.has(step.id) || !step.done(profile, this.sea)) continue;
      this.done.add(step.id);
      this.complete(step);
      changed = true;
    }
    const next = stepIndex(profile, this.sea);
    if (next !== this.index) {
      this.index = next;
      if (profile.log) profile.log.chain = next;
      changed = true;
    }
    if (changed && this.game.persist) this.game.persist();
  }

  complete(step) {
    const game = this.game;
    const line = DONE_LINES[step.id];
    if (line) {
      game.toast(line);
      game.log(line, "lore");
    }
    const fee = FIRST_DESCENT_FEE[step.id];
    if (fee && game.addCredits) game.addCredits(fee, `first descent · ${step.id}`);
    game.bus.emit("goal:done", { id: step.id });
  }

  /* The current goal, worded for the current input, or null once the chain
     is done (the HUD then falls back to pointing home). */
  objective() {
    const game = this.game;
    const profile = game.profile;
    const story = game.story;
    const asking = story ? story.asking() : null;
    if (asking) return coaxing(asking, currentInput());
    const step = currentStep(profile, this.sea);
    if (!step) {
      const research = researchGoal(profile, game.ecology?.species, game.stats?.pressureRating || 140);
      if (research) return research;
      const incomplete = (game.ecology?.species || []).some((sp) =>
        !STAMPS.every((id) => stampsFor(profile.log?.codex?.[sp.index], sp)[id]));
      return { id: "research", text: incomplete
        ? "deeper research awaits — refit the pressure casing at the Hull"
        : "codex complete — every species, every stamp. this sea is in the record.",
        target: null, terminal: incomplete ? "drydock" : "log" };
    }
    const sub = game.sub;
    const station = game.world && game.world.stationPosition;
    if (sub) {
      this._sub.x = sub.position.x;
      this._sub.z = sub.position.z;
      this._sub.depth = sub.depth;
    }
    if (station) {
      this._station.x = station.x;
      this._station.z = station.z;
    }
    const words = step.id.startsWith("word") && story;
    const ctx = {
      profile,
      input: currentInput(),
      sub: this._sub,
      docked: game.mode === "base" || game.mode === "station",
      station: this._station,
      floor: step.id === "kelp" ? this.kelpEdge() : this.bandFloor(step.id),
      rumour: step.id === "survey" ? this.nearestRumour() : null,
      casingCost: step.id.startsWith("casing") ? upgradeCost(profile.upgrades, "pressure") : null,
      word: words ? story.next() : null,
      found: words ? story.found.length : 0,
      total: words ? story.total : 0,
      door: step.id === "door" && story ? story.site : null,
    };
    return objectiveFor(step, ctx);
  }

  /* The closest floor to the boat that is inside the band a step is after. */
  bandFloor(id) {
    const depth = BAND_FLOOR[id];
    const seabed = this.game.world && this.game.world.seabed;
    if (!depth || !seabed || !this.game.sub) return null;
    return nearestFloor(seabed.survey(), this.game.sub.position, depth);
  }

  /* The nearest floor at KELP_DEPTH or deeper, scanned outward from the Hull
     on a fixed set of bearings. Deterministic from the seed because the floor
     is; found once, on the first time anybody asks. */
  kelpEdge() {
    if (this.kelp !== undefined) return this.kelp;
    const world = this.game.world;
    this.kelp = null;
    if (!world) return null;
    const height = typeof world.sampleHeight === "function"
      ? (x, z) => world.sampleHeight(x, z)
      : (x, z) => world.heightAt(x, z);
    const origin = world.stationPosition;
    let best = Infinity;
    for (let b = 0; b < KELP_BEARINGS; b += 1) {
      const a = (b / KELP_BEARINGS) * Math.PI * 2;
      const cx = Math.cos(a);
      const cz = Math.sin(a);
      for (let r = 40; r < Math.min(best, KELP_REACH); r += KELP_STEP) {
        const x = origin.x + cx * r;
        const z = origin.z + cz * r;
        if (height(x, z) <= -KELP_DEPTH) {
          best = r;
          this.kelp = { x, z };
          break;
        }
      }
    }
    return this.kelp;
  }

  /* The closest landmark you have not found that your casing can reach, as
     its rumour rather than its truth, so the survey fee is still for going. */
  nearestRumour() {
    const game = this.game;
    const lms = game.landmarks && game.landmarks.all;
    const sub = game.sub;
    if (!lms || !sub) return null;
    const rating = Number(game.stats && game.stats.pressureRating) || 140;
    let best = null;
    let bestD = Infinity;
    for (const lm of lms) {
      if (lm.found || lm.depth > rating + RUMOUR_SLACK) continue;
      const r = rumourCentre(lm);
      const d = Math.hypot(r.x - sub.position.x, r.z - sub.position.z);
      if (d < bestD) {
        bestD = d;
        best = lm;
        this._rumour.x = r.x;
        this._rumour.z = r.z;
      }
    }
    if (!best) return null;
    this._rumour.name = best.name;
    this._rumour.depth = best.depth;
    return this._rumour;
  }

  dispose() {
    if (this.offCatch) this.offCatch();
    this.offCatch = null;
    this.kelp = undefined;
  }
}

export function currentInput() {
  const body = typeof document !== "undefined" ? document.body : null;
  const input = body && body.dataset ? body.dataset.input : "";
  return input === "pad" || input === "touch" ? input : "mouse";
}
