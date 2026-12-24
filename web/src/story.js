/* The words, out in the water.
 *
 * words.js knows where they fell and what they want; this is the part with
 * sparks in it. A ping goes out and the lost ones answer, one after another as
 * the sound gets to them and back. Near one, a cloud of light turns over in the
 * dark. Put the lamps out and hold still and it settles into a word, and the
 * word comes home with you.
 *
 * What is found lives in profile.story and nowhere else. */

import * as THREE from "three";

import { Door } from "./door.js";
import { verbs } from "./goals.js";
import { Lettering } from "./lettering.js";
import { currentInput } from "./logbook.js";
import { Passage } from "./passage.js";
import { bearingOf } from "./nav.js";
import { clamp01, damp, formatCredits, makeRng, smoothstep } from "./util.js";
import {
  WORDS, advice, answers, coax, lineFor, nextWord, phraseParts, wordFee,
} from "./words.js";

const SPARKS = 1500;
const REPLY_LASTS = 16;          // seconds an answer stays on the scope
const HOLD_WORD = 2.4;           // seconds a finished word hangs there
const LEAVE = 2.2;               // and how long it takes to come aboard

const SPOKEN = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];

const _eye = new THREE.Vector3();
const _to = new THREE.Vector3();

export class Story {
  constructor(game) {
    this.game = game;
    this.time = 0;
    const profile = game.profile;
    this.state = profile.story || (profile.story = { found: [], heard: [], door: 0 });

    this.words = game.world.lost.words;
    this.site = game.world.lost.door;
    // A hand-edited save cannot have found a word this sea never lost.
    const real = new Set(this.words.map((w) => w.index));
    this.state.found = this.state.found.filter((i) => real.has(i));
    this.state.heard = this.state.heard.filter((i) => real.has(i));
    // What the goal chain needs to know about this sea.
    this.sea = { words: this.words.map(({ index, depth }) => ({ index, depth })) };

    const absorb = game.water && game.water.uniforms && game.water.uniforms.uAbsorb;
    this.wisp = new Lettering(SPARKS, absorb);
    this.wisp.object.name = "word";
    this.wisp.uniforms.uThin.value = 0.42;      // it gets through more water than a lamp does
    game.scene.add(this.wisp.object);
    this.near = null;             // the word whose sparks are up
    this.form = 0;
    this.gain = 0;
    this.leaving = 0;             // seconds since the last one was finished
    this.quarter = 0;

    this.pending = [];            // answers still on their way back
    this.replies = [];            // answers the scope is showing
    this.door = new Door(game, this.site);
    this.passage = new Passage(game, () => this.arrived());

    game.garden.bloom = this._bloom();
    this.offs = [
      game.bus.on("sonar:ping", () => this.listen()),
      game.bus.on("goal:done", (e) => { if (e && e.id === "beam") this._hint(); }),
    ];
  }

  get found() { return this.state.found; }
  get total() { return this.words.length; }
  get complete() { return this.found.length >= this.total; }
  /* The scene to draw instead of the sea, or null. */
  get stage() { return this.passage.active ? this.passage : null; }

  knows(index) { return this.found.includes(index); }

  parts() { return phraseParts(this.game.phrase, this.game.ecology.species, this.found); }

  /* For the depth ladder. */
  marks() {
    this._marks = this._marks || this.words.map((w) => ({ id: w.index, depth: w.depth, hue: w.hue, glyph: w.glyph, found: false }));
    for (const m of this._marks) m.found = this.knows(m.id);
    return this._marks;
  }

  /* The word the goal line should be pointing at: one this casing can reach,
     and one that has already answered if there is one. */
  next() {
    const from = this.game.sub.position;
    const word = nextWord(this.words, this.found, this.state.heard, from, this.game.stats.pressureRating);
    if (!word) return null;
    const near = Math.hypot(word.x - from.x, word.y - from.y, word.z - from.z) < WORDS.hear * 0.95;
    return { x: word.x, z: word.z, depth: word.floor, heard: this.state.heard.includes(word.index), near };
  }

  _bloom() {
    return this.state.door ? 1 : 0.5 * (this.found.length / Math.max(1, this.total));
  }

  /* The first anybody hears of it, just after the first fish. */
  _hint() {
    if (this.found.length) return;
    this.game.teach("voice", "under the noise of the pumps, very faint: one word, over and over. "
      + `${verbs(currentInput()).ping} and see if it answers.`, "lore");
  }

  /* ------------------------------------------------------------- hearing -- */

  listen() {
    const back = answers(this.words, this.found, this.game.sub.position);
    for (const a of back) this.pending.push({ ...a, at: this.time + a.delay });
  }

  /* How much of an answer is still showing, 1 when it lands to 0. */
  fadeOf(reply) {
    return clamp01((REPLY_LASTS - (this.time - reply.born)) / 5);
  }

  _answer({ word, distance, strength }) {
    if (this.knows(word.index)) return;
    const game = this.game;
    this.replies = this.replies.filter((r) => r.word !== word);
    this.replies.push({ word, strength, born: this.time });
    if (game.audio) game.audio.sfx("word", { at: word, note: word.index, gain: 0.35 + strength * 0.65 });
    if (this.state.heard.includes(word.index)) return;
    this.state.heard.push(word.index);
    const sub = game.sub;
    const way = SPOKEN[Math.round(bearingOf(word.x - sub.position.x, word.z - sub.position.z) / 45) % 8];
    const under = word.depth - sub.depth;
    const about = Math.max(50, Math.round(distance / 50) * 50);
    const below = under > 400 ? ", a very long way down" : under > 90 ? ", far below you" : "";
    game.log(this.state.heard.length === 1
      ? `something answers. it is not a fish. ${way}, about ${about} m off${below}.`
      : `another voice. ${way}, about ${about} m off${below}.`, "lore");
    game.persist();
  }

  /* ------------------------------------------------------------- finding -- */

  /* What the word beside you wants, while there is one. Beats any other goal. */
  asking() {
    const w = this.near;
    if (!w || this.knows(w.index) || this.game.mode !== "dive") return null;
    const now = this._now(w);
    if (now.distance > WORDS.near * 0.8) return null;
    return { id: "word", ask: advice(now), distance: now.distance, form: this.form, target: { x: w.x, z: w.z } };
  }

  _now(w) {
    const sub = this.game.sub;
    return {
      distance: Math.hypot(w.x - sub.position.x, w.y - sub.position.y, w.z - sub.position.z),
      lamps: sub.lightsOn,
      speed: sub.speed,
    };
  }

  _raise(word) {
    this.near = word;
    this.form = 0;
    this.quarter = 0;
    this.wisp.write(word.word, makeRng(this.game.seed, "sparks", word.index), { tall: 4.4, widest: 19, cloud: 5 });
    this.wisp.hue(word.hue, 0.68);
    this.wisp.object.position.set(word.x, word.y, word.z);
  }

  _wisp(dt) {
    const game = this.game;
    const sub = game.sub;
    const u = this.wisp.uniforms;

    if (this.leaving > 0) {
      // Finished: it hangs there to be read, then comes aboard.
      this.leaving += dt;
      const t = clamp01((this.leaving - HOLD_WORD) / LEAVE);
      u.uLeave.value = t;
      _to.copy(sub.position);
      u.uTo.value.copy(this.wisp.object.worldToLocal(_to));
      if (t >= 1) {
        this.leaving = 0;
        this.near = null;
        this.gain = 0;
        this.wisp.object.visible = false;
      }
    } else {
      let near = null;
      let best = WORDS.near * 1.15;
      for (const w of this.words) {
        if (this.knows(w.index)) continue;
        const d = Math.hypot(w.x - sub.position.x, w.y - sub.position.y, w.z - sub.position.z);
        if (d < best) { best = d; near = w; }
      }
      if (near !== this.near) {
        if (near) this._raise(near);
        else this.near = null;
      }
    }

    const w = this.near;
    if (!w) {
      this.wisp.object.visible = false;
      return;
    }
    const now = this._now(w);
    if (!this.leaving) {
      this.form = coax(this.form, dt, now);
      this._encourage(w, now);
      if (this.form >= 1) this._recover(w);
    }

    // Brighter with the lamps out, brighter still against daylight, and
    // brightest from far off, where it has the most water to get through.
    const day = 1 - smoothstep(40, 200, w.depth);
    const want = (now.lamps ? 0.9 : 1.6) * (1 + day * 1.1) * (1 + smoothstep(25, 110, now.distance) * 2.2)
      * smoothstep(WORDS.near * 1.15, WORDS.near * 0.8, now.distance);
    this.gain = damp(this.gain, want, 2, dt);
    this.wisp.object.visible = this.gain > 0.004;
    u.uTime.value = this.time;
    u.uGain.value = this.gain;
    u.uForm.value = this.leaving ? 1 : this.form;

    // It turns to be read by whoever is reading it.
    game.camera.getWorldPosition(_eye);
    this.wisp.fit(game.camera, game.renderer.domElement.height);
    const face = Math.atan2(_eye.x - w.x, _eye.z - w.z);
    const object = this.wisp.object;
    let turn = (face - object.rotation.y) % (Math.PI * 2);
    if (turn > Math.PI) turn -= Math.PI * 2;
    if (turn < -Math.PI) turn += Math.PI * 2;
    object.rotation.y += turn * Math.min(1, dt * (this.form > 0.3 ? 1.2 : 4));
  }

  /* A note as each quarter of the word settles, and the first time, a hand. */
  _encourage(w, now) {
    const game = this.game;
    if (now.distance < WORDS.near * 0.6) {
      game.teach("word-near", "there: a knot of light, turning over. it is shy of the lamps, and of anything in a hurry.", "lore");
    }
    const q = Math.floor(this.form * 4);
    if (q > this.quarter && q < 4 && game.audio) {
      game.audio.sfx("word", { at: w, note: w.index + q, gain: 0.5 });
    }
    this.quarter = q;
  }

  _recover(w) {
    const game = this.game;
    this.found.push(w.index);
    this.leaving = 1e-3;
    this.replies = this.replies.filter((r) => r.word !== w);
    const fee = wordFee(w.depth);
    game.addCredits(fee, "a word");
    game.log(lineFor(w.word, this.found.length, this.total), "lore");
    game.log(`the Hull wires ${formatCredits(fee)} for it, and does not ask what it is.`, "good");
    if (game.audio) game.audio.sfx("found", { note: w.index, last: this.complete });
    if (game.hud && game.hud.showPhrase) game.hud.showPhrase(this.parts(), w.index);
    if (this.found.length === 1) {
      game.teach("word-fish", "the fish that grew from it have stopped being afraid of you.", "lore");
    }
    game.bus.emit("story:word", { index: w.index, word: w.word, found: this.found.length, total: this.total });
    game.persist(true);
  }

  /* -------------------------------------------------------------- the end -- */

  enter() {
    if (this.passage.active || !this.complete) return;
    this.game.setMode("ending");
    this.passage.begin(this.parts(), this.words);
  }

  /* The far end of the passage: the panel takes it from here. */
  arrived() {
    const game = this.game;
    this.first = !this.state.door;
    this.state.door = 1;
    if (this.first) game.bus.emit("story:door", { dives: game.profile.stats.dives });
    if (game.hud && game.hud.showEnding) game.hud.showEnding(this.parts(), this.first);
    game.persist(true);
  }

  /* Back out onto the sea floor, or home. */
  leave(home) {
    const game = this.game;
    const sub = game.sub;
    this.passage.end();
    sub.hull = sub.hullMax;
    sub.battery = sub.batteryMax;
    if (home) {
      sub.respawn();
      if (game.board) game.board.home();
      game.setMode("base");
      return;
    }
    this.door.stand(sub);
    game.setMode("dive");
    if (this.first) game.log("the sea has not gone dark again behind you. it does not look as if it means to.", "lore");
  }

  update(dt) {
    this.time += dt;
    const game = this.game;
    if (this.passage.active) {
      this.passage.update(dt);
      return;
    }
    for (let i = this.pending.length - 1; i >= 0; i -= 1) {
      if (this.time >= this.pending[i].at) this._answer(this.pending.splice(i, 1)[0]);
    }
    if (this.replies.length) this.replies = this.replies.filter((r) => this.time - r.born < REPLY_LASTS);

    game.garden.bloom = damp(game.garden.bloom, this._bloom(), 0.4, dt);
    const diving = game.mode === "dive";
    if (!diving) {
      this.wisp.object.visible = false;
      this.gain = 0;
    } else {
      this._wisp(dt);
    }
    this.door.update(dt, this.complete);
    if (diving && this.door.through(game.sub)) this.enter();
  }

  resize() {
    this.passage.resize();
  }

  dispose() {
    for (const off of this.offs) off();
    this.wisp.dispose();
    this.door.dispose();
    this.passage.dispose();
  }
}
