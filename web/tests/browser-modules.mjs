// Lets Node import the game's own modules the way play.html's import map does:
// "three" is the vendored copy, and the engine is a global. No second copy of
// three.js, no build. Import this first, then `await import("../src/x.js")`.
import { createRequire, registerHooks } from "node:module";

globalThis.MnemoEngine ??= createRequire(import.meta.url)("../engine.js");

const three = new URL("../vendor/three.module.min.js", import.meta.url).href;
registerHooks({
  resolve: (name, context, next) =>
    name === "three" ? { url: three, format: "module", shortCircuit: true } : next(name, context),
});
