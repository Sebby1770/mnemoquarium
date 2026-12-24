/* How you like things, on this machine. Not part of any sea: a phrase should
 * not decide which key puts the lamps out.
 *
 * Which keys do what, how wide the window is, how big the instruments are and
 * how much is allowed to move. Pure apart from localStorage, which it can do
 * without. Everything that names a key in a sentence asks here for the name. */

import { HOTKEYS } from "./config.js";

export const PREFS_KEY = "mnemoquarium.prefs.v1";

/* What can be moved, in the order the list shows it. Escape cannot be: it has
   to work when everything else is wrong. */
export const ACTIONS = [
  ["forward", "Ahead"], ["back", "Astern"], ["left", "Left"], ["right", "Right"],
  ["up", "Rise"], ["down", "Sink"], ["boost", "Boost"], ["dock", "Dock and use"],
  ["lights", "Lamps"], ["sonar", "Ping"], ["cargo", "Hold"], ["map", "Chart"],
  ["photo", "Photograph"], ["cabin", "Walk inside"], ["cycle", "Next weapon"],
  ["weapon1", "Harpoon"], ["weapon2", "Torpedo"], ["weapon3", "Lance"], ["weapon4", "Net"],
];
const FACTORY = { ...HOTKEYS, cabin: ["KeyV"] };

export const FOV = { least: 62, most: 100, usual: 78 };
export const SIZE = { least: 0.85, most: 1.3, usual: 1 };
export const MOTIONS = ["auto", "less", "full"];

const range = (v, { least, most, usual }) => {
  const n = Number(v);
  return v != null && Number.isFinite(n) ? Math.min(most, Math.max(least, n)) : usual;
};
const factoryKeys = () => Object.fromEntries(ACTIONS.map(([id]) => [id, [...FACTORY[id]]]));
export const bindable = (code) => /^[A-Za-z][A-Za-z0-9]{1,23}$/.test(code || "") && !/^(Escape|Meta|OS|F\d|Unidentified)/.test(code);

/* Anything at all in, something you can steer with out. */
export function clean(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const keys = {};
  const used = new Set();
  let whole = !!src.keys && typeof src.keys === "object";
  if (whole) {
    for (const [id] of ACTIONS) {
      const codes = (Array.isArray(src.keys[id]) ? src.keys[id] : []).filter((c) => typeof c === "string" && bindable(c) && !used.has(c)).slice(0, 2);
      codes.forEach((c) => used.add(c));
      keys[id] = codes;
      if (!codes.length) whole = false;
    }
  }
  return {
    keys: whole ? keys : factoryKeys(),
    fov: Math.round(range(src.fov, FOV)),
    size: Math.round(range(src.size, SIZE) * 100) / 100,
    motion: MOTIONS.includes(src.motion) ? src.motion : "auto",
  };
}

function read() {
  try {
    return clean(JSON.parse(localStorage.getItem(PREFS_KEY) || "null"));
  } catch (err) {
    return clean(null);
  }
}

export const prefs = read();

let actions = new Map();
const listeners = new Set();

function index() {
  actions = new Map();
  for (const [id, codes] of Object.entries(prefs.keys)) for (const code of codes) actions.set(code, id);
  for (const code of HOTKEYS.pause) actions.set(code, "pause");
}
index();

/* Change some of it, keep it, and tell whoever asked to be told. */
export function setPrefs(patch) {
  Object.assign(prefs, clean({ ...prefs, ...patch }));
  index();
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch (err) {
    void err;   // private browsing: it lasts until the page is closed
  }
  for (const fn of listeners) fn(prefs);
}

export function onPrefs(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const actionFor = (code) => actions.get(code) || null;

/* Give a key to an action. Whoever had it gets the old one, so nothing is ever
   left without a key. -> the action that was swapped, or null. */
export function bind(action, code) {
  if (!prefs.keys[action] || !bindable(code)) return null;
  const keys = Object.fromEntries(Object.entries(prefs.keys).map(([id, codes]) => [id, [...codes]]));
  const was = keys[action][0];
  const holder = Object.keys(keys).find((id) => id !== action && keys[id].includes(code)) || null;
  keys[action] = [code];
  if (holder) keys[holder] = [was, ...keys[holder].filter((c) => c !== code)].filter((c, i, all) => all.indexOf(c) === i).slice(0, 1);
  setPrefs({ keys });
  return holder;
}

export function resetKeys() {
  setPrefs({ keys: factoryKeys() });
}

/* ------------------------------------------------------------- key names */

const NAMES = {
  ShiftLeft: "Shift", ShiftRight: "R Shift", ControlLeft: "Ctrl", ControlRight: "R Ctrl", AltLeft: "Alt", AltRight: "R Alt",
  ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→", Backquote: "`", Minus: "-", Equal: "=", BracketLeft: "[",
  BracketRight: "]", Backslash: "\\", Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Slash: "/", CapsLock: "Caps",
};
let layout = null;   // what the keys are printed with here, when the browser will say

export function keyName(code) {
  const printed = layout && layout.get(code);
  if (printed && printed.trim()) return printed.toUpperCase();
  if (NAMES[code]) return NAMES[code];
  return String(code || "").replace(/^(Key|Digit)/, "").replace(/^Numpad/, "Num ");
}

export const keyFor = (action) => keyName((prefs.keys[action] || HOTKEYS[action] || [""])[0]);

/* A codes list is where the keys are, not what is printed on them: on a French
   keyboard "KeyW" says Z. Chromium will tell us; the others show the code. */
export function learnLayout() {
  const board = typeof navigator !== "undefined" && navigator.keyboard;
  if (!board || !board.getLayoutMap) return;
  board.getLayoutMap().then((map) => {
    layout = map;
    for (const fn of listeners) fn(prefs);
  }).catch(() => {});
}

/* ---------------------------------------------------------------- motion */

/* The computer's own switch: asked for once, then listened to. The answer is
   kept here because Chromium sends no change event to somebody who has read
   `matches` since the switch was thrown, and the camera asks every frame. */
let calm = null;

function computerSays() {
  if (calm !== null) return calm;
  calm = false;
  try {
    const query = matchMedia("(prefers-reduced-motion: reduce)");
    calm = query.matches;
    query.addEventListener("change", (e) => {
      calm = e.matches;
      for (const fn of listeners) fn(prefs);
    });
  } catch (err) {
    void err;   // no such thing here: whatever it said first stands
  }
  return calm;
}

export function still() {
  return prefs.motion === "auto" ? computerSays() : prefs.motion === "less";
}

/* What the page itself has to know: the size of a rem, whether things may move,
   and the name of every key written into it with data-bound. */
export function dressPage(doc = document) {
  const root = doc.documentElement;
  root.style.fontSize = prefs.size === 1 ? "" : `${prefs.size * 100}%`;
  root.dataset.motion = still() ? "less" : "full";
  for (const node of doc.querySelectorAll("[data-bound]")) node.textContent = keyFor(node.dataset.bound);
}
