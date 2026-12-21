"use strict";
// Siren pattern engine, mirroring ModelExtras' sirens.cpp.

// ---------------------------------------------------------------- pattern engine (mirrors ModelExtras)
function flatPattern(p) {
  const out = [];
  if (!Array.isArray(p)) return out;
  for (const e of p) {
    if (Array.isArray(e)) { if (e.length < 2) continue; for (let n = 0; n < (+e[0] || 0); n++) for (let k = 1; k < e.length; k++) out.push(Math.max(0, +e[k] || 0)); }
    else out.push(Math.max(0, +e || 0));
  }
  return out;
}
function isOnState(v) { return v === true || v === 1 || v === "1" || v === "true"; }
function patternOn(e, t) {
  const s0 = isOnState(e.state), d = Math.max(0, +e.delay || 0);
  if (t < d) return false;
  const p = flatPattern(e.pattern);
  if (!p.length) return s0;
  const tot = p.reduce((a, b) => a + b, 0);
  if (tot <= 0) return s0;
  const end0 = Math.max(p[0], d);
  if (t < end0) return s0;
  let x = (t - end0) % tot;
  for (let k = 1; k <= p.length; k++) { const i = k % p.length; if (x < p[i]) return (i % 2 === 0) ? s0 : !s0; x -= p[i]; }
  return s0;
}
function resolveColor(c, depth = 0) {
  if (c == null) return [255, 255, 255, 255];
  if (typeof c === "string") {
    const refs = (cfg && cfg.sirens && cfg.sirens.references && cfg.sirens.references.colors) || {};
    if (refs[c] !== undefined && depth < 4) return resolveColor(refs[c], depth + 1);
    const h = c.replace(/^#|^0x/i, "");
    if (/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(h)) return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length === 8 ? parseInt(h.slice(6, 8), 16) : 255];
    return [255, 255, 255, 255];
  }
  if (Array.isArray(c)) return [c[0] ?? 255, c[1] ?? 255, c[2] ?? 255, c[3] ?? 255].map(Number);
  if (typeof c === "object") return [c.red ?? c.r ?? 255, c.green ?? c.g ?? 255, c.blue ?? c.b ?? 255, c.alpha ?? c.a ?? 255].map(Number);
  return [255, 255, 255, 255];
}
function withRef(e) {
  if (!e || !e.reference) return e;
  const tpl = cfg.sirens && cfg.sirens.references && cfg.sirens.references[e.reference];
  return tpl && typeof tpl === "object" ? Object.assign({}, tpl, e) : e;
}
function colorAt(e, t) {
  let col = resolveColor(e.color);
  if (Array.isArray(e.colors) && e.colors.length) {
    const L = e.colors.filter(Array.isArray).map(x => [Math.max(0, +x[0] || 0), x[1]]);
    const tot = L.reduce((a, b) => a + b[0], 0);
    if (L.length && tot > 0 && t >= L[0][0]) {
      let x = (t - L[0][0]) % tot;
      for (let k = 0; k < L.length; k++) { const len = L[(k + 1) % L.length][0]; if (x < len) { col = resolveColor(L[k][1]); break; } x -= len; }
    }
  }
  return col;
}
function evalSiren(e, t) { e = withRef(e); return { on: patternOn(e, t), color: colorAt(e, t), e }; }
function rotatorAngle(e, t) {
  const r = e.rotator || {}, time = Math.max(1, +r.time || 1000), radius = r.radius == null ? 360 : +r.radius, off = +r.offset || 0;
  const dirs = { clockwise: 0, "counter-clockwise": 1, switch: 2 }; let dir = typeof r.direction === "string" ? dirs[r.direction] ?? 0 : (+r.direction || 0);
  const ease = r.type === "ease" || r.type === 1;
  let prog = (t % time) / time;
  if (ease) prog = (1 - Math.cos(Math.PI * prog)) / 2;
  if (dir === 2 && Math.floor(t / time) % 2 === 1) dir = 3;
  if (dir === 0) return 360 - prog * radius;
  if (dir === 1) return prog * radius;
  if (dir === 2) return 360 - (prog * radius + off);
  return prog * radius + off;
}
