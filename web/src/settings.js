/* The part of the settings that belongs to you and not to the sea: the same
 * list on the pause screen and on the menu. */

import { ACTIONS, FOV, SIZE, bind, bindable, keyFor, onPrefs, prefs, resetKeys, setPrefs } from "./prefs.js";
import { packSea } from "./save.js";

/* Hand somebody their sea as a file. False when there is nothing to hand over. */
export function keepSea(profile) {
  const text = packSea(profile);
  if (!text) return false;
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `mnemoquarium-${profile.phrase.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "sea"}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return true;
}

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

const LABEL = Object.fromEntries(ACTIONS);

function slider(text, { least, most }, step, get, set, show) {
  const row = el("label", "row-toggle");
  const input = el("input");
  input.type = "range";
  Object.assign(input, { min: String(least), max: String(most), step: String(step) });
  const value = el("output", "row-value");
  row.append(el("span", null, text), input, value);
  input.addEventListener("input", () => set(Number(input.value)));
  return { row, sync() { input.value = String(get()); value.textContent = show(get()); } };
}

/* Builds the rows into `parent`, after `anchor` if there is one. -> undo */
export function mountSettings(parent, anchor = null) {
  const wide = slider("Field of view", FOV, 1, () => prefs.fov, (fov) => setPrefs({ fov }), (v) => `${v}°`);
  const size = slider("Size of the instruments", SIZE, 0.05, () => prefs.size, (n) => setPrefs({ size: n }), (v) => `${Math.round(v * 100)}%`);

  const motion = el("label", "row-toggle");
  const pick = el("select");
  for (const [value, text] of [["auto", "Whatever this computer asks for"], ["less", "Less: no shake, no rush, no fades"], ["full", "All of it"]]) {
    const opt = el("option", null, text);
    opt.value = value;
    pick.append(opt);
  }
  pick.addEventListener("change", () => setPrefs({ motion: pick.value }));
  motion.append(el("span", null, "Movement"), pick);

  const keys = el("details", "keys-list");
  const grid = el("div", "keys-grid");
  const note = el("p", "hint", "Choose one, then press the key you want. Escape always means stop.");
  note.setAttribute("role", "status");
  const back = el("button", "linkish", "put every key back");
  back.type = "button";
  const rows = ACTIONS.map(([id, text]) => {
    const b = el("button", "key-row");
    b.type = "button";
    const cap = el("kbd");
    b.append(el("span", null, text), cap);
    b.addEventListener("click", () => listen(id, b));
    grid.append(b);
    return { id, b, cap };
  });
  keys.append(el("summary", null, "Keys"), grid, note, back);

  let waiting = null;
  const stop = () => {
    if (!waiting) return;
    window.removeEventListener("keydown", heard, true);
    window.removeEventListener("pointerdown", stop, true);
    waiting = null;
    sync();
  };
  /* On the capture phase and going no further: the key you are choosing must
     not also ping, or let go of the pause screen. */
  const heard = (e) => {
    e.preventDefault();
    e.stopImmediatePropagation();
    // Still the press that chose the row, held a little long.
    if (!waiting || e.repeat) return;
    const { id } = waiting;
    if (e.code !== "Escape" && !bindable(e.code)) {
      note.textContent = "That one belongs to the computer. Try another, or Escape to leave it.";
      return;
    }
    if (e.code === "Escape") note.textContent = "Left as it was.";
    else {
      const swapped = bind(id, e.code);
      note.textContent = swapped ? `${LABEL[id]}: now ${keyFor(id)}. ${LABEL[swapped]}: now ${keyFor(swapped)}.` : `${LABEL[id]}: now ${keyFor(id)}.`;
    }
    stop();
  };
  const listen = (id, b) => {
    stop();
    waiting = { id };
    b.dataset.waiting = "1";
    b.querySelector("kbd").textContent = "press a key";
    window.addEventListener("keydown", heard, true);
    window.addEventListener("pointerdown", stop, true);
  };
  back.addEventListener("click", () => {
    resetKeys();
    note.textContent = "Every key is back where it was.";
  });

  const sync = () => {
    wide.sync();
    size.sync();
    pick.value = prefs.motion;
    for (const { id, b, cap } of rows) {
      delete b.dataset.waiting;
      cap.textContent = keyFor(id);
    }
  };
  const nodes = [wide.row, size.row, motion, keys];
  if (anchor) anchor.after(...nodes);
  else parent.append(...nodes);
  sync();
  const off = onPrefs(() => { if (!waiting) sync(); });
  return () => {
    stop();
    off();
    for (const node of nodes) node.remove();
  };
}
