"use strict";
// App state, undo/redo history and the unsaved-changes flag.

// ---------------------------------------------------------------- app state
let cfg = null;                 // the config object being edited
let cfgSource = null;           // {dir: FileSystemDirectoryHandle|null, name, path, isNew}
let originalText = null;        // file text as loaded (for the .bak copy)
let scene = null;               // loaded vehicle
let game = null;                // scanned game folder
let models = [];                // selectable vehicles
let curModel = null;
let dirty = false;
let curState = null;
let sel = new Set();
let simT = 0, playing = true, sirenOn = true, speed = 1, night = true, glow = 1;
let undoStack = [], redoStack = [];

const isSirenKey = (k, v) => /^(siren_?)?\d+$/i.test(k) && v && typeof v === "object" && !Array.isArray(v);
const keyId = k => parseInt(k.replace(/^siren_?/i, ""), 10);
function statesObj() { if (!cfg.sirens) cfg.sirens = {}; if (!cfg.sirens.states || typeof cfg.sirens.states !== "object") cfg.sirens.states = {}; return cfg.sirens.states; }
function stateNames() { return Object.keys(statesObj()).sort(); }
function stateEntries(name) { const s = statesObj()[name] || {}, m = new Map(); for (const k of Object.keys(s)) if (isSirenKey(k, s[k])) m.set(keyId(k), { key: k, e: s[k] }); return m; }
function entryOf(id, name = curState) { const r = stateEntries(name).get(id); return r ? r.e : null; }
function allIds() {
  const ids = new Set();
  if (scene) for (const id of scene.sirenIds) if (!isGone(id)) ids.add(id);
  if (cfg) for (const n of stateNames()) for (const id of stateEntries(n).keys()) ids.add(id);
  return [...ids].sort((a, b) => a - b);
}

// ---------------------------------------------------------------- history / dirty
// Older ModelExtras configs ("Converted from AVS", minver 20000) put the modes straight under "sirens"
// ("sirens": {"emergency": {...}, "hazard": {...}}) instead of inside "sirens.states". Both are read; the editor
// works on the "states" form and writes a file back in the layout it was loaded with.
let legacyLayout = false, lastLoad = null;
const SIRENS_RESERVED = new Set(["references", "states", "imvehft"]);
function looksLikeState(v) { return v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).some(k => isSirenKey(k, v[k])); }
function normalizeCfg(j) {
  if (!j || typeof j !== "object" || Array.isArray(j)) throw new Error("The config is not a JSON object");
  if (!j.sirens || typeof j.sirens !== "object") j.sirens = {};
  const s = j.sirens; let legacy = false;
  if (Array.isArray(s.states)) { const o = {}; s.states.forEach((x, i) => o[String(i)] = x); s.states = o; }
  if (!s.states || typeof s.states !== "object") {
    const states = {}, rest = {};
    for (const k of Object.keys(s)) (!SIRENS_RESERVED.has(k) && looksLikeState(s[k]) ? states : rest)[k] = s[k];
    if (Object.keys(states).length) { legacy = true; j.sirens = Object.assign(rest, { states }); }
    else s.states = {};
  }
  return { cfg: j, legacy };
}
function exportCfg() {
  if (!legacyLayout) return cfg;
  const out = JSON.parse(JSON.stringify(cfg)), st = out.sirens.states || {}; delete out.sirens.states;
  Object.assign(out.sirens, st); return out;
}
function snapshot() { return JSON.stringify({ c: cfg, m: moves, r: removed, a: added, t: turns }); }
function restore(snap) { const o = JSON.parse(snap); cfg = o.c; moves = o.m || {}; removed = o.r || {}; added = o.a || {}; turns = o.t || {}; applyMoves(); }
let lastSnap = null;
function changed(opts = {}) {
  const snap = snapshot();
  if (snap === lastSnap) return;
  if (lastSnap !== null) { undoStack.push(lastSnap); if (undoStack.length > 200) undoStack.shift(); redoStack = []; }
  lastSnap = snap; dirty = true;
  refreshUI(opts);
}
function resetHistory() { undoStack = []; redoStack = []; lastSnap = snapshot(); dirty = false; }
function imvChanged(prev) { if (!!(cfg.sirens && cfg.sirens.imvehft) !== prev) rebuildScene(); }
function undo() { if (!undoStack.length) return; const p = !!cfg.sirens.imvehft; redoStack.push(lastSnap); lastSnap = undoStack.pop(); restore(lastSnap); imvChanged(p); dirty = true; refreshUI(); }
function redo() { if (!redoStack.length) return; const p = !!cfg.sirens.imvehft; undoStack.push(lastSnap); lastSnap = redoStack.pop(); restore(lastSnap); imvChanged(p); dirty = true; refreshUI(); }
