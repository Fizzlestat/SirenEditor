"use strict";
// GTA file formats: RenderWare stream (DFF), TXD textures, IMG v2 archives.

// ---------------------------------------------------------------- RenderWare stream
function rwVer(v) { return (v & 0xFFFF0000) ? (((v >>> 14) & 0x3FF00) + 0x30000) | ((v >>> 16) & 0x3F) : v << 8; }
function chunks(dv, start, end) {
  const out = []; let o = start;
  while (o + 12 <= end) {
    const type = dv.getUint32(o, true), size = dv.getUint32(o + 4, true), ver = dv.getUint32(o + 8, true);
    if (o + 12 + size > end || size > end) break;
    out.push({ type, size, ver: rwVer(ver), data: o + 12, end: o + 12 + size });
    o += 12 + size;
  }
  return out;
}
const cstr = (u8, o, n) => { let s = ""; for (let i = 0; i < n && u8[o + i]; i++) s += String.fromCharCode(u8[o + i]); return s; };

function parseDFF(buf) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf);
  const top = chunks(dv, 0, buf.byteLength);
  const clump = top.find(c => c.type === 0x10);
  if (!clump) throw new Error("No clump in this DFF (is it a vehicle model?)");
  const frames = [], geoms = [], atomics = [];
  for (const c of chunks(dv, clump.data, clump.end)) {
    if (c.type === 0x0E) {
      const sub = chunks(dv, c.data, c.end); const st = sub.find(s => s.type === 1);
      const n = dv.getUint32(st.data, true);
      for (let i = 0; i < n; i++) {
        const o = st.data + 4 + i * 56, rot = [];
        for (let k = 0; k < 9; k++) rot.push(dv.getFloat32(o + k * 4, true));
        frames.push({ rot, pos: [dv.getFloat32(o + 36, true), dv.getFloat32(o + 40, true), dv.getFloat32(o + 44, true)], parent: dv.getInt32(o + 48, true), name: "", posOff: o + 36 });
      }
      sub.filter(s => s.type === 3).forEach((ext, i) => {
        if (!frames[i]) return;
        for (const e of chunks(dv, ext.data, ext.end)) if (e.type === 0x0253F2FE) { frames[i].name = cstr(u8, e.data, e.size); frames[i].nameOff = e.data; }
      });
    } else if (c.type === 0x1A) {
      for (const g of chunks(dv, c.data, c.end)) if (g.type === 0x0F) geoms.push(parseGeom(dv, u8, g));
    } else if (c.type === 0x14) {
      const st = chunks(dv, c.data, c.end).find(s => s.type === 1);
      atomics.push({ frame: dv.getUint32(st.data, true), geom: dv.getUint32(st.data + 4, true) });
    }
  }
  return { frames, geoms, atomics, buf };
}
function parseGeom(dv, u8, g) {
  const sub = chunks(dv, g.data, g.end), st = sub.find(s => s.type === 1);
  let o = st.data;
  const flags = dv.getUint16(o, true), nUVb = dv.getUint8(o + 2), nTri = dv.getInt32(o + 4, true), nVert = dv.getInt32(o + 8, true);
  o += 16;
  if (st.ver < 0x34000) o += 12;
  const nUV = nUVb || ((flags & 0x80) ? 2 : (flags & 0x04) ? 1 : 0);
  if (flags & 0x08) o += nVert * 4;                                   // prelit colours (not used)
  let uv = null;
  if (nUV) { uv = new Float32Array(nVert * 2); for (let i = 0; i < nVert * 2; i++) uv[i] = dv.getFloat32(o + i * 4, true); }
  o += nUV * nVert * 8;
  const triOff = o, ext3 = sub.find(s => s.type === 3), bmc = ext3 && chunks(dv, ext3.data, ext3.end).find(s => s.type === 0x50E), binOff = bmc ? bmc.data : -1;
  const tris = new Uint32Array(Math.max(0, nTri) * 4);                // a,b,c,mat
  for (let i = 0; i < nTri; i++) {
    const p = o + i * 8;
    tris[i * 4 + 1] = dv.getUint16(p, true); tris[i * 4] = dv.getUint16(p + 2, true);
    tris[i * 4 + 3] = dv.getUint16(p + 4, true); tris[i * 4 + 2] = dv.getUint16(p + 6, true);
  }
  o += nTri * 8;
  o += 16;                                                             // bounding sphere
  const hasV = dv.getInt32(o, true), hasN = dv.getInt32(o + 4, true); o += 8;
  const pos = new Float32Array(nVert * 3), posOff = hasV ? o : -1;
  if (hasV) { for (let i = 0; i < nVert * 3; i++) pos[i] = dv.getFloat32(o + i * 4, true); o += nVert * 12; }
  let nrm = null;
  if (hasN) { nrm = new Float32Array(nVert * 3); for (let i = 0; i < nVert * 3; i++) nrm[i] = dv.getFloat32(o + i * 4, true); }
  const mats = [];
  const ml = sub.find(s => s.type === 8);
  if (ml) {
    const mlsub = chunks(dv, ml.data, ml.end), mst = mlsub.find(s => s.type === 1);
    const n = dv.getUint32(mst.data, true), idx = [];
    for (let i = 0; i < n; i++) idx.push(dv.getInt32(mst.data + 4 + i * 4, true));
    const real = mlsub.filter(s => s.type === 7).map(m => {
      const ms = chunks(dv, m.data, m.end), s1 = ms.find(s => s.type === 1);
      const color = [u8[s1.data + 4], u8[s1.data + 5], u8[s1.data + 6], u8[s1.data + 7]];
      let tex = "";
      const tx = ms.find(s => s.type === 6);
      if (tx) { const ts = chunks(dv, tx.data, tx.end).filter(s => s.type === 2); if (ts[0]) tex = cstr(u8, ts[0].data, ts[0].size).toLowerCase(); }
      return { color, tex, colorOff: s1.data + 4 };
    });
    let r = 0;
    for (let i = 0; i < n; i++) mats.push(idx[i] < 0 ? real[r++] : mats[idx[i]]);
  }
  if (!nTri) {                                                         // fall back to the bin-mesh split
    const ext = sub.find(s => s.type === 3);
    const bm = ext && chunks(dv, ext.data, ext.end).find(s => s.type === 0x50E);
    if (bm) {
      const strip = dv.getUint32(bm.data, true) === 1, nm = dv.getUint32(bm.data + 4, true), list = [];
      let p = bm.data + 12;
      for (let m = 0; m < nm; m++) {
        const ni = dv.getUint32(p, true), mat = dv.getUint32(p + 4, true); p += 8;
        const ix = []; for (let k = 0; k < ni; k++) ix.push(dv.getUint32(p + k * 4, true)); p += ni * 4;
        if (strip) { for (let k = 2; k < ni; k++) { const a = ix[k - 2], b = ix[k - 1], c = ix[k]; if (a !== b && b !== c && a !== c) list.push(k & 1 ? b : a, k & 1 ? a : b, c, mat); } }
        else for (let k = 0; k + 2 < ni; k += 3) list.push(ix[k], ix[k + 1], ix[k + 2], mat);
      }
      return { pos, posOff, nrm: nrm || calcNormals(pos, list), uv, tris: Uint32Array.from(list), mats, triOff, nTri: 0, binOff };
    }
  }
  return { pos, posOff, nrm: nrm || calcNormals(pos, tris), uv, tris, mats, triOff, nTri: Math.max(0, nTri), binOff };
}
function calcNormals(pos, tris) {
  const n = new Float32Array(pos.length);
  for (let i = 0; i < tris.length; i += 4) {
    const a = tris[i] * 3, b = tris[i + 1] * 3, c = tris[i + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const k of [a, b, c]) { n[k] += nx; n[k + 1] += ny; n[k + 2] += nz; }
  }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; }
  return n;
}

// ---------------------------------------------------------------- TXD
function parseTXD(buf) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf), out = {};
  const top = chunks(dv, 0, buf.byteLength).find(c => c.type === 0x16);
  if (!top) return out;
  for (const t of chunks(dv, top.data, top.end)) {
    if (t.type !== 0x15) continue;
    try {
      const st = chunks(dv, t.data, t.end).find(s => s.type === 1); let o = st.data;
      const platform = dv.getUint32(o, true);
      const name = cstr(u8, o + 8, 32).toLowerCase();
      const rf = dv.getUint32(o + 72, true), d3d = dv.getUint32(o + 76, true);
      const w = dv.getUint16(o + 80, true), h = dv.getUint16(o + 82, true);
      const comp = dv.getUint8(o + 87);
      o += 88;
      let pal = null;
      if (rf & 0x2000) { pal = u8.slice(o, o + 1024); o += 1024; } else if (rf & 0x4000) { pal = u8.slice(o, o + 64); o += 64; }
      const size = dv.getUint32(o, true); o += 4;
      const data = u8.subarray(o, o + size);
      let dxt = 0;
      if (platform === 9 && (comp & 8)) { const fc = String.fromCharCode(d3d & 255, (d3d >> 8) & 255, (d3d >> 16) & 255, (d3d >> 24) & 255); dxt = fc === "DXT1" ? 1 : fc === "DXT3" ? 3 : fc === "DXT5" ? 5 : 0; }
      else if (platform === 8 && comp) dxt = comp;
      let rgba;
      if (dxt) rgba = decodeDXT(data, w, h, dxt);
      else if (pal) { rgba = new Uint8Array(w * h * 4); const pal4 = !!(rf & 0x4000); for (let i = 0; i < w * h; i++) { const ix = pal4 ? ((data[i >> 1] >> ((i & 1) * 4)) & 15) : data[i]; rgba.set(pal.subarray(ix * 4, ix * 4 + 4), i * 4); } }
      else rgba = decodeRaw(data, w, h, rf & 0xF00, platform === 9 ? d3d : 0);
      if (rgba) out[name] = { w, h, rgba, alpha: hasAlpha(rgba) };
    } catch (e) { console.warn("TXD texture skipped", e); }
  }
  return out;
}
function hasAlpha(px) { for (let i = 3; i < px.length; i += 4) if (px[i] < 250) return true; return false; }
function c565(v) { return [((v >> 11) & 31) * 255 / 31 | 0, ((v >> 5) & 63) * 255 / 63 | 0, (v & 31) * 255 / 31 | 0]; }
function decodeDXT(d, w, h, type) {
  const out = new Uint8Array(w * h * 4), bw = Math.max(1, (w + 3) >> 2), bh = Math.max(1, (h + 3) >> 2);
  const dv = new DataView(d.buffer, d.byteOffset, d.byteLength); let o = 0;
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    let al = null;
    if (type === 3) { al = new Uint8Array(16); for (let i = 0; i < 8; i++) { const b = d[o + i]; al[i * 2] = (b & 15) * 17; al[i * 2 + 1] = (b >> 4) * 17; } o += 8; }
    else if (type === 5) {
      const a0 = d[o], a1 = d[o + 1], tab = [a0, a1];
      if (a0 > a1) for (let k = 1; k < 7; k++) tab.push(((7 - k) * a0 + k * a1) / 7 | 0);
      else { for (let k = 1; k < 5; k++) tab.push(((5 - k) * a0 + k * a1) / 5 | 0); tab.push(0, 255); }
      const lo = d[o + 2] | (d[o + 3] << 8) | (d[o + 4] << 16), hi = d[o + 5] | (d[o + 6] << 8) | (d[o + 7] << 16);
      al = new Uint8Array(16); for (let i = 0; i < 16; i++) al[i] = tab[i < 8 ? (lo >> (3 * i)) & 7 : (hi >> (3 * (i - 8))) & 7];
      o += 8;
    }
    if (o + 8 > d.length) return out;
    const v0 = dv.getUint16(o, true), v1 = dv.getUint16(o + 2, true), bits = dv.getUint32(o + 4, true); o += 8;
    const p0 = c565(v0), p1 = c565(v1), pal = [p0.concat(255), p1.concat(255)];
    if (type === 1 && v0 <= v1) pal.push([(p0[0] + p1[0]) >> 1, (p0[1] + p1[1]) >> 1, (p0[2] + p1[2]) >> 1, 255], [0, 0, 0, 0]);
    else pal.push([(2 * p0[0] + p1[0]) / 3 | 0, (2 * p0[1] + p1[1]) / 3 | 0, (2 * p0[2] + p1[2]) / 3 | 0, 255], [(p0[0] + 2 * p1[0]) / 3 | 0, (p0[1] + 2 * p1[1]) / 3 | 0, (p0[2] + 2 * p1[2]) / 3 | 0, 255]);
    for (let i = 0; i < 16; i++) {
      const x = bx * 4 + (i & 3), y = by * 4 + (i >> 2); if (x >= w || y >= h) continue;
      const c = pal[(bits >>> (2 * i)) & 3], q = (y * w + x) * 4;
      out[q] = c[0]; out[q + 1] = c[1]; out[q + 2] = c[2]; out[q + 3] = al ? al[i] : c[3];
    }
  }
  return out;
}
function decodeRaw(d, w, h, fmt, d3d) {
  const out = new Uint8Array(w * h * 4), n = w * h;
  const dv = new DataView(d.buffer, d.byteOffset, d.byteLength);
  if (d3d === 50) { for (let i = 0; i < n; i++) out.set([d[i], d[i], d[i], 255], i * 4); return out; }
  for (let i = 0; i < n; i++) {
    const q = i * 4;
    if (fmt === 0x500 || fmt === 0x600) { out[q] = d[q + 2]; out[q + 1] = d[q + 1]; out[q + 2] = d[q]; out[q + 3] = fmt === 0x500 ? d[q + 3] : 255; }
    else {
      if (2 * i + 2 > d.length) break;
      const v = dv.getUint16(i * 2, true);
      if (fmt === 0x200) { const c = c565(v); out.set([c[0], c[1], c[2], 255], q); }
      else if (fmt === 0x300) out.set([((v >> 8) & 15) * 17, ((v >> 4) & 15) * 17, (v & 15) * 17, ((v >> 12) & 15) * 17], q);
      else out.set([((v >> 10) & 31) * 255 / 31 | 0, ((v >> 5) & 31) * 255 / 31 | 0, (v & 31) * 255 / 31 | 0, fmt === 0xA00 ? 255 : (v & 0x8000 ? 255 : 0)], q);
    }
  }
  return out;
}

// ---------------------------------------------------------------- IMG (gta3.img, version 2)
async function readImgDir(file) {
  const head = new DataView(await file.slice(0, 8).arrayBuffer());
  if (String.fromCharCode(head.getUint8(0), head.getUint8(1), head.getUint8(2), head.getUint8(3)) !== "VER2") return null;
  const n = head.getUint32(4, true), dv = new DataView(await file.slice(8, 8 + n * 32).arrayBuffer()), u8 = new Uint8Array(dv.buffer);
  const map = new Map();
  for (let i = 0; i < n; i++) {
    const o = i * 32, off = dv.getUint32(o, true), s1 = dv.getUint16(o + 4, true), s2 = dv.getUint16(o + 6, true);
    map.set(cstr(u8, o + 8, 24).toLowerCase(), { off: off * 2048, size: (s2 || s1) * 2048 });
  }
  return map;
}
