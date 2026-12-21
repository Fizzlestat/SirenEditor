"use strict";
// Moving, adding, turning and mirroring lights, and writing them into the DFF.

// ---------------------------------------------------------------- moving lights
// A light's in-game position is its siren dummy (corona) plus its lens mesh (the material that lights up).
// Moves are kept as vehicle-space offsets per siren ID on top of the DFF as loaded, and written into the DFF on save.
let moves = {}, removed = {}, savedMoves = "[]", savedCfg = "";      // removed: id -> "all" (lens + dummy) | "dummy" | "lens"
const lensGone = id => removed[id] === "all" || removed[id] === "lens", dummyGone = id => removed[id] === "all" || removed[id] === "dummy";
const movesKey = () => JSON.stringify([Object.keys(moves).sort((a, b) => a - b).map(k => [k, moves[k].map(v => +v.toFixed(5))]), Object.keys(removed).sort((a, b) => a - b).map(k => [k, removed[k]]), Object.keys(added).sort((a, b) => a - b).map(k => [k, added[k]]), Object.keys(turns).sort((a, b) => a - b).map(k => [k, turns[k]])]);
const isGone = id => removed[id] === "all";
function cleanMoves() { for (const k of Object.keys(moves)) if (moves[k].every(v => Math.abs(v) < 1e-5)) delete moves[k]; }
function inv3(m) {                                   // inverse of a matrix's 3x3 part, as a vector function
  const a = m[0], b = m[4], c = m[8], d = m[1], e = m[5], f = m[9], g = m[2], h = m[6], i = m[10];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = (a * A + b * B + c * C) || 1;
  const r = [A, -(b * i - c * h), b * f - c * e, B, a * i - c * g, -(a * f - c * d), C, -(a * h - b * g), a * e - b * d].map(v => v / det);
  return v => [r[0] * v[0] + r[1] * v[1] + r[2] * v[2], r[3] * v[0] + r[4] * v[1] + r[5] * v[2], r[6] * v[0] + r[7] * v[1] + r[8] * v[2]];
}
function staticWorld(frames) {
  const W = []; const get = (i, depth = 0) => { if (W[i]) return W[i]; const f = frames[i]; let m = M4.frame(f); if (f.parent >= 0 && f.parent !== i && depth < 64) m = M4.mul(get(f.parent, depth + 1), m); return (W[i] = m); };
  frames.forEach((_, i) => get(i)); return W;
}
function prepMoves(s, dff, imv) {
  const frames = dff.frames, W = staticWorld(frames), ident = v => v.slice();
  const dummyOf = new Map(); for (const [id, info] of s.sirenMap) for (const f of info.dummies) dummyOf.set(f, id);
  const underDummy = (fi, id) => { for (let k = 0, i = fi; i >= 0 && k < 64; k++, i = frames[i].parent) if (dummyOf.get(i) === id) return true; return false; };
  s.dummyMoves = [...dummyOf].map(([i, id]) => ({ i, id, toLocal: frames[i].parent >= 0 ? inv3(W[frames[i].parent]) : ident }));
  s.geomMoves = [];
  dff.geoms.forEach((g, gi) => {
    const at = dff.atomics.find(a => a.geom === gi); if (!at || !frames[at.frame]) return;
    const owner = new Int32Array(g.pos.length / 3).fill(-2);        // -2 unused, -1 body / mixed, else siren id
    const idOfTri = t => { const mt = g.mats[g.tris[t + 3]], k = mt ? matKind(mt.color, imv) : {}; return k.siren != null ? k.siren : -1; };
    for (let t = 0; t < g.tris.length; t += 4) { const id = idOfTri(t); for (let j = 0; j < 3; j++) { const v = g.tris[t + j]; owner[v] = owner[v] === -2 ? id : owner[v] === id ? id : -1; } }
    const by = new Map(), shared = new Map();
    for (let v = 0; v < owner.length; v++) if (owner[v] >= 0) { if (!by.has(owner[v])) by.set(owner[v], []); by.get(owner[v]).push(v); }
    for (let t = 0; t < g.tris.length; t += 4) { const id = idOfTri(t); if (id < 0) continue; for (let j = 0; j < 3; j++) if (owner[g.tris[t + j]] === -1) { if (!shared.has(id)) shared.set(id, new Set()); shared.get(id).add(g.tris[t + j]); } }
    for (const id of [...by.keys()]) if (underDummy(at.frame, id)) by.delete(id);          // mesh hangs under its own dummy: it moves with it
    for (const [id, set] of shared) { const info = s.sirenMap.get(id); if (info && !/_(dam|vlo|lo)$/i.test(frames[at.frame].name)) info.shared = (info.shared || 0) + set.size; }
    if (by.size) s.geomMoves.push({ gi, base: g.pos, frame: at.frame, toLocal: inv3(W[at.frame]), verts: new Map([...by].map(([k, v]) => [k, Uint32Array.from(v)])), touched: false, cur: null });
  });
}
function applyMoves() {
  const s = scene; if (!s || !s.dummyMoves) return;
  syncAdded();
  for (const d of s.dummyMoves) { const f = s.frames[d.i], mv = moves[d.id], dl = mv ? d.toLocal(mv) : [0, 0, 0]; s.local[d.i] = M4.frame({ rot: turns[d.id] ? turnRot(f.rot, turns[d.id]) : f.rot, pos: [f.pos[0] + dl[0], f.pos[1] + dl[1], f.pos[2] + dl[2]] }); }
  for (const gm of s.geomMoves) {
    const any = [...gm.verts.keys()].some(id => moves[id]); if (!any && !gm.touched) continue;
    const pos = gm.base.slice();
    for (const [id, vs] of gm.verts) { const mv = moves[id]; if (!mv) continue; const dl = gm.toLocal(mv); for (const v of vs) { pos[v * 3] += dl[0]; pos[v * 3 + 1] += dl[1]; pos[v * 3 + 2] += dl[2]; } }
    gm.touched = any; gm.cur = any ? pos : null;
    for (const p of s.parts) if (p.gi === gm.gi) { gl.bindBuffer(gl.ARRAY_BUFFER, p.bufs[0]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, pos); p.posArr = pos; }
  }
  computeWorld(s, simT);
}
function patchedDFF(report) {                        // the loaded DFF with the current light positions / deletions written in
  const src = lastLoad.parsed, out = src.buf.slice(0), dv = new DataView(out), u8 = new Uint8Array(out);
  const imv = !!(cfg && cfg.sirens && cfg.sirens.imvehft);
  for (const d of scene.dummyMoves) { const mv = moves[d.id]; if (!mv) continue; const f = src.frames[d.i], dl = d.toLocal(mv); for (let k = 0; k < 3; k++) dv.setFloat32(f.posOff + k * 4, f.pos[k] + dl[k], true); }
  for (const gm of scene.geomMoves) { const g = src.geoms[gm.gi]; if (!gm.cur || g.posOff < 0) continue; for (let i = 0; i < gm.cur.length; i++) dv.setFloat32(g.posOff + i * 4, gm.cur[i], true); }
  // deleted lenses: their triangles collapse to a point (in the triangle list and the bin-mesh the game draws from),
  // and their material stops being a siren colour so ModelExtras ignores it. Same file size, nothing re-indexed.
  const gone = new Set(Object.keys(removed).filter(lensGone).map(Number));
  if (gone.size) src.geoms.forEach(g => {
    const kill = new Set(); g.mats.forEach((m, i) => { const k = m && matKind(m.color, imv); if (k && k.siren != null && gone.has(k.siren)) kill.add(i); });
    if (!kill.size) return;
    for (let t = 0; t < g.nTri; t++) { const p = g.triOff + t * 8; if (kill.has(dv.getUint16(p + 4, true))) { const a = dv.getUint16(p + 2, true); dv.setUint16(p, a, true); dv.setUint16(p + 6, a, true); } }
    if (g.binOff >= 0) {
      const nm = dv.getUint32(g.binOff + 4, true); let p = g.binOff + 12;
      for (let m = 0; m < nm; m++) { const ni = dv.getUint32(p, true), mat = dv.getUint32(p + 4, true); p += 8; if (kill.has(mat) && ni) { const a = dv.getUint32(p, true); for (let k = 1; k < ni; k++) dv.setUint32(p + k * 4, a, true); } p += ni * 4; }
    }
    for (const i of kill) { const off = g.mats[i].colorOff; if (imv) u8[off + 1] = 1; else u8[off + 1] = 254; }   // G 0->1 / 255->254
  });
  // deleted dummies: removed from the frame list when nothing hangs under them, otherwise renamed so ModelExtras skips them
  const drop = new Set(), renamed = [];
  for (const d of scene.dummyMoves) if (dummyGone(d.id)) drop.add(d.i);
  const hasKids = i => src.frames.some(f => f.parent === i) || src.atomics.some(a => a.frame === i);
  for (const i of [...drop]) if (hasKids(i)) { drop.delete(i); const f = src.frames[i]; if (f.nameOff != null) { u8[f.nameOff] = 0x78; renamed.push(f.name); } }    // "siren5" -> "xiren5"
  for (const d of scene.dummyMoves) { const t = turns[d.id]; if (!t || drop.has(d.i)) continue; const r = turnRot(src.frames[d.i].rot, t), o = src.frames[d.i].posOff - 36; r.forEach((v, k) => dv.setFloat32(o + k * 4, v, true)); }
  if (report) report.renamed = renamed;
  return appendLights(drop.size ? removeFrames(out, drop) : out);
}
function removeFrames(buf, drop) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf);
  const top = chunks(dv, 0, buf.byteLength), clump = top.find(c => c.type === 0x10);
  const cl = chunks(dv, clump.data, clump.end), fl = cl.find(c => c.type === 0x0E);
  const sub = chunks(dv, fl.data, fl.end), st = sub.find(s => s.type === 1), exts = sub.filter(s => s.type === 3);
  const n = dv.getUint32(st.data, true);
  if (exts.length !== n || cl.some(c => c.type === 0x12)) throw new Error("unusual frame list, dummies not removed");
  const map = []; let k = 0; for (let i = 0; i < n; i++) map[i] = drop.has(i) ? -1 : k++;
  for (const c of cl) if (c.type === 0x14) { const s = chunks(dv, c.data, c.end).find(x => x.type === 1); dv.setUint32(s.data, map[dv.getUint32(s.data, true)], true); }
  const ver = c => dv.getUint32(c.data - 4, true);
  const hdr = (type, size, v) => { const b = new Uint8Array(12), d = new DataView(b.buffer); d.setUint32(0, type, true); d.setUint32(4, size, true); d.setUint32(8, v, true); return b; };
  const body = new Uint8Array(4 + k * 56), bd = new DataView(body.buffer); bd.setUint32(0, k, true);
  for (let i = 0, j = 0; i < n; i++) {
    if (drop.has(i)) continue;
    body.set(u8.subarray(st.data + 4 + i * 56, st.data + 4 + (i + 1) * 56), 4 + j * 56);
    const par = bd.getInt32(4 + j * 56 + 48, true); bd.setInt32(4 + j * 56 + 48, par >= 0 ? map[par] : par, true); j++;
  }
  const keptExt = exts.filter((_, i) => !drop.has(i)).map(e => u8.subarray(e.data - 12, e.end));
  const flBody = [hdr(1, body.length, ver(st)), body, ...keptExt], flLen = flBody.reduce((a, b) => a + b.length, 0);
  const clBody = [u8.subarray(clump.data, fl.data - 12), hdr(0x0E, flLen, ver(fl)), ...flBody, u8.subarray(fl.end, clump.end)], clLen = clBody.reduce((a, b) => a + b.length, 0);
  const all = [u8.subarray(0, clump.data - 12), hdr(0x10, clLen, ver(clump)), ...clBody, u8.subarray(clump.end)];
  const res = new Uint8Array(all.reduce((a, b) => a + b.length, 0)); let o = 0; for (const p of all) { res.set(p, o); o += p.length; }
  return res.buffer;
}
function deleteLights(ids, mode) {                   // mode "all" | "dummy" | "lens"
  for (const id of ids) {
    const info = scene.sirenMap.get(id); if (!info) continue;
    if (added[id]) {                                 // a light made here: lens only -> drop the lens, otherwise forget it
      if (mode === "lens") { added[id].lens = false; continue; }
      delete added[id]; delete moves[id];
      for (const st of Object.values(statesObj())) for (const k of Object.keys(st)) if (isSirenKey(k, st[k]) && keyId(k) === id) delete st[k];
      continue;
    }
    const m = mode === "dummy" && info.mats ? "dummy" : mode === "lens" && info.dummies.length ? "lens" : "all";
    if (m === "dummy" && !info.dummies.length) continue;
    if (m === "lens" && !info.mats) continue;
    removed[id] = m;
    if (m === "all") { delete moves[id]; for (const st of Object.values(statesObj())) for (const k of Object.keys(st)) if (isSirenKey(k, st[k]) && keyId(k) === id) delete st[k]; }
  }
  applyMoves(); changed({ keepSel: true });
}
function restoreLights(ids) { for (const id of ids) delete removed[id]; applyMoves(); changed({ keepSel: true }); }

// ---------------------------------------------------------------- new lights
// added: id -> { pos:[x,y,z] (vehicle space, moves[id] goes on top), lens:bool, w, h (m), face:"rear"|"front"|"left"|"right"|"up" }
// Saved as a new dummy frame (siren<id>, or light_em<id> for ImVehFt) under the root, plus, with a lens,
// a small box mesh in the siren colour as its own atomic on that frame.
let added = {};
// ---- facing. ModelExtras: angle = atan2(right.y, right.x) of the dummy's LOCAL matrix; the light faces (-sin a, cos a)
// in vehicle space (angle 0 = forward). Directional coronas show within ±radius/2 of that; "inversed-directional" adds 180.
let turns = {};                                      // id -> extra degrees about the vertical axis, for existing dummies
const rz = (v, deg) => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [c * v[0] - s * v[1], s * v[0] + c * v[1], v[2]]; };
const turnRot = (rot, deg) => [...rz(rot.slice(0, 3), deg), ...rz(rot.slice(3, 6), deg), ...rz(rot.slice(6, 9), deg)];
const normDeg = d => ((Math.round(d) % 360) + 360) % 360;
function facingAngle(id) {                           // degrees, or null when the light has no dummy
  const info = scene && scene.sirenMap.get(id); if (!info || dummyGone(id)) return null;
  if (info.added) return added[id] ? (added[id].turn || 0) : null;
  if (!info.dummies.length) return null;
  const r = turnRot(scene.frames[info.dummies[0]].rot, turns[id] || 0);
  return Math.atan2(r[1], r[0]) * 180 / Math.PI;
}
function turnLights(deg) {
  if (!scene || !sel.size) return;
  const tg = moveTargets(Math.min(...sel)).concat([...sel].filter(id => !anchorOf(id)).map(id => [id, false]));
  for (const [id, flip] of tg) {
    if (facingAngle(id) == null) continue;
    const d = flip ? -deg : deg;
    if (added[id]) added[id].turn = normDeg((added[id].turn || 0) + d);
    else { turns[id] = normDeg((turns[id] || 0) + d); if (!turns[id]) delete turns[id]; }
  }
  applyMoves(); changed({ keepSel: true });
}
const FACES = { rear: [0, -1, 0], front: [0, 1, 0], left: [-1, 0, 0], right: [1, 0, 0], up: [0, 0, 1] };
function lensGeom(L, id, imv) {                       // thin box, normal along FACES[L.face]; returns {pos,nrm,tris,mats} around (0,0,0)
  const n = FACES[L.face] || FACES.rear, up = L.face === "up" ? [0, 1, 0] : [0, 0, 1];
  const u = [up[1] * n[2] - up[2] * n[1], up[2] * n[0] - up[0] * n[2], up[0] * n[1] - up[1] * n[0]];
  const hw = L.w / 2, hh = L.h / 2, d = 0.006;
  const P = (a, b, c) => [0, 1, 2].map(k => u[k] * a + up[k] * b + n[k] * c);
  const pos = [], nrm = [], tris = [];
  const face = (corners, fn) => { const b = pos.length / 3; corners.forEach(c => { pos.push(...c); nrm.push(...fn); }); tris.push(b, b + 1, b + 2, 0, b, b + 2, b + 3, 0); };
  const neg = v => v.map(x => -x);
  face([P(-hw, -hh, d), P(hw, -hh, d), P(hw, hh, d), P(-hw, hh, d)], n);                 // front (lit face)
  face([P(hw, -hh, -d), P(-hw, -hh, -d), P(-hw, hh, -d), P(hw, hh, -d)], neg(n));
  face([P(-hw, hh, -d), P(-hw, hh, d), P(hw, hh, d), P(hw, hh, -d)], up);
  face([P(-hw, -hh, d), P(-hw, -hh, -d), P(hw, -hh, -d), P(hw, -hh, d)], neg(up));
  face([P(hw, -hh, d), P(hw, -hh, -d), P(hw, hh, -d), P(hw, hh, d)], u);
  face([P(-hw, -hh, -d), P(-hw, -hh, d), P(-hw, hh, d), P(-hw, hh, -d)], neg(u));
  const color = imv ? [256 - id, 0, 0, 255] : [id, 255, 255, 255];
  return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), uv: null, tris: Uint32Array.from(tris), mats: [{ color, tex: "" }] };
}
function syncAdded() {                                // keep the scene's virtual entries + preview meshes in step with `added`
  const s = scene; if (!s) return;
  const imv = !!(cfg && cfg.sirens && cfg.sirens.imvehft);
  s.addedParts = s.addedParts || new Map();
  for (const [id, ap] of s.addedParts) if (!added[id] || ap.key !== JSON.stringify([added[id], imv])) { gl.deleteVertexArray(ap.part.vao); ap.part.bufs.forEach(b => gl.deleteBuffer(b)); s.addedParts.delete(id); }
  for (const id of [...s.sirenMap.keys()]) if (s.sirenMap.get(id).added && !added[id]) s.sirenMap.delete(id);
  for (const k of Object.keys(added)) {
    const id = +k, L = added[k];
    s.sirenMap.set(id, { mats: L.lens ? 1 : 0, dummies: [], pts: [], added: true });
    if (L.lens && !s.addedParts.has(id)) s.addedParts.set(id, { key: JSON.stringify([L, imv]), part: makePart(lensGeom(L, id, imv), () => null, imv, -1, () => ({ mats: 0, dummies: [], pts: [] })) });
  }
  s.sirenIds = [...s.sirenMap.keys()].sort((a, b) => a - b);
}
function freeId() {
  const used = new Set(allIds()); if (scene) scene.sirenIds.forEach(i => used.add(i));
  const imv = !!(cfg && cfg.sirens && cfg.sirens.imvehft), max = imv ? 16 : 254;
  for (let i = 1; i <= max; i++) if (!used.has(i)) return i;
  return null;
}
function newLight() {
  if (!scene || !cfg) return;
  let id = freeId(); if (id == null) return alert("No free siren ID left.");
  const ans = prompt("ID for the new light (a free one is suggested):", id); if (ans == null) return;
  id = parseInt(ans, 10);
  if (!(id >= 1 && id <= 254) || scene.sirenMap.has(id)) return alert("That ID is not free in this model.");
  const b = scene.bounds, from = sel.size ? anchorOf(Math.min(...sel)) : null;
  const pos = from ? [from[0], from[1], from[2] + 0.08] : [b.c[0], b.mn[1] + 0.05, b.c[2] + (b.mx[2] - b.c[2]) * 0.5];
  const face = Math.abs(pos[1] - b.c[1]) > (b.mx[1] - b.c[1]) * 0.6 ? (pos[1] < b.c[1] ? "rear" : "front") : Math.abs(pos[0]) > (b.mx[0] - b.c[0]) * 0.6 ? (pos[0] < 0 ? "left" : "right") : "up";
  added[id] = { pos, lens: true, w: 0.08, h: 0.035, face, turn: { rear: 180, left: 90, right: 270 }[face] || 0 };
  if (curState && !entryOf(id)) statesObj()[curState][String(id)] = { color: "Red", pattern: [250, 250], state: 1 };
  const refs = (cfg.sirens.references && cfg.sirens.references.colors) || {};
  if (curState && !refs.Red) { const e = statesObj()[curState][String(id)]; e.color = [255, 20, 10, 70]; }
  sel = new Set([id]); applyMoves();
  $("cMove").checked = true; moveModeChanged();
  changed({ keepSel: true });
  setStatus("Siren " + id + " added. Drag it into place (Move lights is on), or type X/Y/Z in the light panel. Save writes it into the .dff.", "ok");
}
function addedAnchor(id) { const L = added[id], mv = moves[id] || [0, 0, 0]; return [L.pos[0] + mv[0], L.pos[1] + mv[1], L.pos[2] + mv[2]]; }
function appendLights(buf) {                         // add frames (+ lens geometry and atomic) for every new light
  const ids = Object.keys(added).map(Number).filter(id => !removed[id]); if (!ids.length) return buf;
  const imv = !!(cfg && cfg.sirens && cfg.sirens.imvehft);
  const dv = new DataView(buf), u8 = new Uint8Array(buf);
  const top = chunks(dv, 0, buf.byteLength), clump = top.find(c => c.type === 0x10);
  const cl = chunks(dv, clump.data, clump.end), cst = cl.find(c => c.type === 1), fl = cl.find(c => c.type === 0x0E), gll = cl.find(c => c.type === 0x1A);
  const V = dv.getUint32(clump.data - 4, true);
  const fsub = chunks(dv, fl.data, fl.end), fst = fsub.find(s => s.type === 1), nF = dv.getUint32(fst.data, true);
  const gsub = chunks(dv, gll.data, gll.end), gst = gsub.find(s => s.type === 1), nG = dv.getUint32(gst.data, true);
  const parsed = parseDFF(buf), root = Math.max(0, parsed.frames.findIndex(f => f.parent < 0));
  const W = staticWorld(parsed.frames), toRoot = inv3(W[root]), rp = [W[root][12], W[root][13], W[root][14]];
  const oldGeo = rwVer(V) < 0x34000;                  // pre-3.4 geometry structs carry 3 surface-property floats
  const chunk = (type, parts) => { const len = parts.reduce((a, p) => a + p.length, 0), h = new Uint8Array(12), d = new DataView(h.buffer); d.setUint32(0, type, true); d.setUint32(4, len, true); d.setUint32(8, V, true); const o = new Uint8Array(12 + len); o.set(h, 0); let k = 12; for (const p of parts) { o.set(p, k); k += p.length; } return o; };
  const bytes = (n, fill) => { const a = new Uint8Array(n), d = new DataView(a.buffer); fill(d); return a; };
  const frameEntries = [], frameExts = [], geoms = [], atomics = [];
  ids.forEach((id, k) => {
    const a = addedAnchor(id), lp = toRoot([a[0] - rp[0], a[1] - rp[1], a[2] - rp[2]]);
    const tr = added[id].turn || 0, ca = Math.cos(tr * Math.PI / 180), sa = Math.sin(tr * Math.PI / 180);
    frameEntries.push(bytes(56, d => { [ca, sa, 0, -sa, ca, 0, 0, 0, 1].forEach((v, i) => d.setFloat32(i * 4, v, true)); lp.forEach((v, i) => d.setFloat32(36 + i * 4, v, true)); d.setInt32(48, root, true); d.setUint32(52, 0, true); }));
    const name = new TextEncoder().encode((imv ? "light_em" : "siren") + id);
    frameExts.push(chunk(3, [chunk(0x0253F2FE, [name])]));
    const L = added[id]; if (!L.lens) return;
    const g = lensGeom(L, id, imv), nV = g.pos.length / 3, nT = g.tris.length / 4;
    // the frame is turned by `turn` (the light's facing); the lens keeps its own orientation, so counter-rotate it
    const lv = []; for (let i = 0; i < nV; i++) lv.push(...rz(toRoot([g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]]), -tr));
    const ln = []; for (let i = 0; i < nV; i++) { const v = rz(toRoot([g.nrm[i * 3], g.nrm[i * 3 + 1], g.nrm[i * 3 + 2]]), -tr), l = Math.hypot(...v) || 1; ln.push(v[0] / l, v[1] / l, v[2] / l); }
    const rad = Math.hypot(L.w / 2, L.h / 2, 0.006);
    const gs = bytes(16 + (oldGeo ? 12 : 0) + nT * 8 + 16 + 8 + nV * 24, d => {
      d.setUint16(0, 0x02 | 0x10 | 0x20 | 0x40, true); d.setUint8(2, 0); d.setUint8(3, 0); d.setInt32(4, nT, true); d.setInt32(8, nV, true); d.setInt32(12, 1, true);
      let o = 16; if (oldGeo) { d.setFloat32(16, 1, true); d.setFloat32(20, 1, true); d.setFloat32(24, 1, true); o = 28; }
      for (let t = 0; t < nT; t++) { d.setUint16(o, g.tris[t * 4 + 1], true); d.setUint16(o + 2, g.tris[t * 4], true); d.setUint16(o + 4, 0, true); d.setUint16(o + 6, g.tris[t * 4 + 2], true); o += 8; }
      d.setFloat32(o, 0, true); d.setFloat32(o + 4, 0, true); d.setFloat32(o + 8, 0, true); d.setFloat32(o + 12, rad, true); o += 16;
      d.setInt32(o, 1, true); d.setInt32(o + 4, 1, true); o += 8;
      for (const v of lv) { d.setFloat32(o, v, true); o += 4; } for (const v of ln) { d.setFloat32(o, v, true); o += 4; }
    });
    const m = g.mats[0].color;
    const mat = chunk(7, [chunk(1, [bytes(28, d => { d.setUint32(0, 0, true); m.forEach((c, i) => d.setUint8(4 + i, c)); d.setInt32(8, 0, true); d.setInt32(12, 0, true); d.setFloat32(16, 1, true); d.setFloat32(20, 1, true); d.setFloat32(24, 1, true); })]), chunk(3, [])]);
    const mlist = chunk(8, [chunk(1, [bytes(8, d => { d.setUint32(0, 1, true); d.setInt32(4, -1, true); })]), mat]);
    const bin = chunk(0x50E, [bytes(12 + 8 + nT * 12, d => { d.setUint32(0, 0, true); d.setUint32(4, 1, true); d.setUint32(8, nT * 3, true); d.setUint32(12, nT * 3, true); d.setUint32(16, 0, true); let o = 20; for (let t = 0; t < nT; t++) for (let j = 0; j < 3; j++) { d.setUint32(o, g.tris[t * 4 + j], true); o += 4; } })]);
    geoms.push(chunk(0x0F, [chunk(1, [gs]), mlist, chunk(3, [bin])]));
    atomics.push(chunk(0x14, [chunk(1, [bytes(16, d => { d.setUint32(0, nF + k, true); d.setUint32(4, nG + geoms.length - 1, true); d.setUint32(8, 5, true); d.setUint32(12, 0, true); })]), chunk(3, [])]));
  });
  // frame list: struct grows by the new entries, extensions appended after the old ones
  const fstBody = new Uint8Array(fst.size + frameEntries.length * 56); fstBody.set(u8.subarray(fst.data, fst.end)); new DataView(fstBody.buffer).setUint32(0, nF + frameEntries.length, true);
  frameEntries.forEach((e, i) => fstBody.set(e, fst.size + i * 56));
  const flParts = [chunk(1, [fstBody]), ...fsub.filter(s => s.type !== 1).map(s => u8.subarray(s.data - 12, s.end)), ...frameExts];
  // geometry list
  const gstBody = u8.slice(gst.data, gst.end); new DataView(gstBody.buffer).setUint32(0, nG + geoms.length, true);
  const glParts = [chunk(1, [gstBody]), ...gsub.filter(s => s.type !== 1).map(s => u8.subarray(s.data - 12, s.end)), ...geoms];
  // clump: struct atomic count, new atomics after the last atomic
  const cstBody = u8.slice(cst.data, cst.end); new DataView(cstBody.buffer).setUint32(0, dv.getUint32(cst.data, true) + atomics.length, true);
  const lastAt = cl.map(c => c.type).lastIndexOf(0x14);
  const clParts = [];
  cl.forEach((c, i) => {
    if (c === cst) clParts.push(chunk(1, [cstBody]));
    else if (c === fl) clParts.push(chunk(0x0E, flParts));
    else if (c === gll) clParts.push(chunk(0x1A, glParts));
    else clParts.push(u8.subarray(c.data - 12, c.end));
    if (i === lastAt) clParts.push(...atomics);
  });
  const newClump = chunk(0x10, clParts);
  const all = [u8.subarray(0, clump.data - 12), newClump, u8.subarray(clump.end)];
  const res = new Uint8Array(all.reduce((a, b) => a + b.length, 0)); let o = 0; for (const p of all) { res.set(p, o); o += p.length; }
  return res.buffer;
}
function mirrorPartner(id) {
  const a = anchorOf(id); if (!a || Math.abs(a[0]) < 0.03) return null;
  let best = null, bd = 0.12;
  for (const o of scene.sirenIds) { if (o === id) continue; const b = anchorOf(o); if (!b) continue; const d = Math.hypot(b[0] + a[0], b[1] - a[1], b[2] - a[2]); if (d < bd) { bd = d; best = o; } }
  return best;
}
// which lights a move of the selection touches, and whether each mirrors X (other side of the car)
function moveTargets(primary) {
  const ids = new Set(sel), mir = $("cMirror").checked;
  if (mir) for (const id of [...sel]) { const p = mirrorPartner(id); if (p != null) ids.add(p); }
  const px = (anchorOf(primary) || [0])[0];
  return [...ids].filter(id => anchorOf(id)).map(id => { const ax = anchorOf(id)[0]; return [id, mir && Math.abs(px) > 0.03 && Math.abs(ax) > 0.03 && Math.sign(ax) !== Math.sign(px)]; });
}
function moveBy(targets, base, d) {
  for (const [id, flip] of targets) { const b = base[id] || [0, 0, 0]; moves[id] = [b[0] + (flip ? -d[0] : d[0]), b[1] + d[1], b[2] + d[2]]; }
  cleanMoves(); applyMoves(); updatePosFields();
}
function updatePosFields() {
  if (!$("pX") || !sel.size) return; const a = anchorOf(Math.min(...sel)); if (!a) return;
  ["pX", "pY", "pZ"].forEach((k, i) => { if (document.activeElement !== $(k)) $(k).value = a[i].toFixed(3); });
  if ($("pReset")) $("pReset").disabled = ![...sel].some(id => moves[id]);
}
