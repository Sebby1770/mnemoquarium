/* The notice board: game.board.
 *
 * contracts.js knows what a job is; this knows which three are up, which ones
 * you took, and when the Hull owes you money. It listens to the same events
 * everything else does and keeps the slips in the save. */

import { CREATURES, ZONES } from "./config.js";
import { AMBIENT_KINDS } from "./ambient.js";
import { SLOTS, advance, complete, readable, standing, wording, writeSlip } from "./contracts.js";
import { fishValue, upgradeLevel } from "./progression.js";

const STALE = 150;   // seconds under way before the slips nobody took are changed

/* The hunters somebody might ask you to deal with. Not the ones with names. */
const HUNTERS = Object.values(CREATURES)
  .filter((c) => !c.unique && !c.mythic && !c.boss)
  .map((c) => ({ id: c.id, hp: c.hp, top: Math.min(...ZONES.filter((z) => z.hostiles.some(([id]) => id === c.id)).map((z) => z.top)) }))
  .filter((c) => Number.isFinite(c.top));

const SUBJECTS = [
  ...Object.entries(AMBIENT_KINDS).map(([id, k]) => ({ id, top: k.depth[0], risky: false })),
  ...HUNTERS.filter((h) => h.hp >= 60).map((h) => ({ id: h.id, top: h.top, risky: true })),
];

const _under = { type: "under", depth: 0, moved: 0, lamps: false };

export class Board {
  constructor(game) {
    this.game = game;
    this.names = (kind, target) => {
      if (kind === "bring") return game.ecology.species[target]?.name || "";
      return CREATURES[target]?.name || AMBIENT_KINDS[target]?.name || "";
    };
    const state = this.state;
    state.slips = Array.from({ length: SLOTS }, (_, i) => (readable(state.slips[i], this.names) ? state.slips[i] : null));
    // A board nobody has read yet: its slips are as old as this visit.
    if (!state.serial) state.at = game.profile.stats.time || 0;
    this.fill();

    const on = (name, fn) => game.bus.on(name, fn);
    this.offs = [
      on("economy:sold", (e) => this.tell({ type: "sold", goods: (e && e.goods) || [] })),
      on("creature:killed", (e) => this.tell({ type: "killed", id: e?.creature?.type?.id })),
      on("landmark:found", () => this.tell({ type: "surveyed" })),
      on("photo:taken", (e) => this.tell({ type: "photo", subjects: (e && e.subjects) || [] })),
      on("sub:destroyed", () => this.tell({ type: "lost" })),
      on("station:dock", () => this.home()),
    ];
  }

  get state() {
    const p = this.game.profile;
    if (!p.board || !Array.isArray(p.board.slips)) p.board = { slips: [], serial: 0, paid: 0, at: 0 };
    return p.board;
  }

  get slips() { return this.state.slips; }

  /* The jobs you have taken, for the hold and the pause screen. */
  taken() { return this.slips.filter((s) => s && s.taken); }

  describe(slip) {
    return { ...wording(slip, this.names), standing: standing(slip), done: complete(slip) };
  }

  /* What this boat could be asked for today. */
  context() {
    const { profile, stats, ecology, landmarks } = this.game;
    const seen = new Set(profile.stats.discovered || []);
    const rating = stats.pressureRating;
    return {
      tier: upgradeLevel(profile.upgrades, "pressure"),
      rating,
      slots: stats.cargoSlots,
      species: ecology.species.map((sp) => ({
        index: sp.index,
        top: sp.zone.top,
        seen: seen.has(sp.index),
        value: fishValue(sp, { rarity: "common" }, Math.min(rating, (sp.zone.top + Math.min(sp.zone.bottom, rating)) / 2)),
      })),
      hunters: HUNTERS,
      subjects: SUBJECTS,
      surveys: (landmarks?.all || []).filter((lm) => !lm.found && lm.depth < rating - 10).length,
    };
  }

  /* Something new on every bare pin. */
  fill() {
    const s = this.state;
    let ctx = null;
    for (let i = 0; i < SLOTS; i += 1) {
      if (s.slips[i]) continue;
      ctx = ctx || this.context();
      s.serial += 1;
      s.slips[i] = writeSlip(this.game.seed ?? this.game.profile.seed, s.serial, ctx, s.slips);
    }
  }

  /* You are at the Hull again. `lost` if the boat did not bring you: towed, or
     blown up to the surface. Work that was finished is paid either way. */
  home(lost = false) {
    this.tell({ type: lost ? "lost" : "home" });
    this.settle();
    this.turn();
  }

  /* Out long enough to matter, in one dive or several: the slips you left are
     gone. Only this starts the clock again. */
  turn() {
    const s = this.state;
    const time = this.game.profile.stats.time || 0;
    if (time - s.at >= STALE) {
      s.at = time;
      s.slips = s.slips.map((slip) => (slip && slip.taken ? slip : null));
    }
    this.fill();
    this.changed();
  }

  take(i) {
    const slip = this.slips[i];
    if (!slip || slip.taken) return false;
    slip.taken = 1;
    slip.progress = 0;
    this.game.log(`taken: ${this.describe(slip).title}.`, "info");
    this.changed();
    return true;
  }

  /* No penalty and no hurry, but the pin stays bare until you have been out. */
  handBack(i) {
    const slip = this.slips[i];
    if (!slip || !slip.taken) return false;
    if (complete(slip)) {
      this.settle();
      return true;
    }
    this.slips[i] = null;
    this.changed();
    return true;
  }

  tell(event) {
    let moved = false;
    for (const slip of this.slips) {
      if (!slip || !slip.taken) continue;
      const before = slip.progress;
      const after = advance(slip, event);
      if (after === before) continue;
      slip.progress = after;
      moved = true;
      this.announce(slip, before);
    }
    if (!moved) return;
    if (event.type !== "under") this.changed();
    if (this.game.sub?.docked) this.settle();
  }

  announce(slip, before) {
    const { game } = this;
    const { title } = this.describe(slip);
    if (complete(slip)) {
      if (!game.sub?.docked) game.toast(`done · ${title} · the Hull will pay`);
      this.changed();
    } else if (slip.kind === "depth" && slip.progress > before) {
      game.toast("that is deep enough. now take the number home.");
      this.changed();
    } else if (slip.kind === "dark") {
      if (slip.progress === 0 && before > 20) game.toast("the run is broken. it starts again from here.");
      else if (before === 0) game.toast(`counting · ${slip.need} m, and keep the lamps out`);
    } else if (slip.progress > before) {
      game.log(`${title}: ${standing(slip)}.`, "good");
    }
  }

  settle() {
    const { game } = this;
    let paid = false;
    for (let i = 0; i < SLOTS; i += 1) {
      const slip = this.slips[i];
      if (!complete(slip)) continue;
      const { title } = this.describe(slip);
      this.slips[i] = null;
      this.state.paid += 1;
      paid = true;
      game.addCredits(slip.fee, "contract");
      game.toast(`paid · ${title} · +${slip.fee} cr`);
      game.log(`the Hull takes the slip down and pays ${slip.fee}. ${title}.`, "good");
      game.bus.emit("contract:paid", { kind: slip.kind, fee: slip.fee });
    }
    if (!paid) return;
    if (game.audio) game.audio.sfx("sell");
    this.fill();
    this.changed();
  }

  changed() {
    this.game.dirty = true;
    this.game.bus.emit("contract:changed", {});
  }

  update(dt) {
    const { game } = this;
    if (game.mode !== "dive" || !game.sub || game.sub.docked) return;
    _under.depth = game.sub.depth;
    _under.moved = game.sub.speed * dt;
    _under.lamps = game.sub.lightsOn;
    this.tell(_under);
  }

  dispose() {
    for (const off of this.offs) off();
    this.offs = [];
  }
}
