"use strict";
// Building the 3D scene from a DFF/TXD and drawing each frame.

function makePart(g, findTex, imv, frame, sid) {
  const nV = g.pos.length / 3;
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const bufs = [];
  const put = (loc, data, size) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0); bufs.push(b); };
  put(0, g.pos, 3); put(1, g.nrm, 3); put(2, g.uv || new Float32Array(nV * 2), 2);
  const byMat = new Map();
  for (let i = 0; i < g.tris.length; i += 4) { const m = g.tris[i + 3]; if (!byMat.has(m)) byMat.set(m, []); byMat.get(m).push(g.tris[i], g.tris[i + 1], g.tris[i + 2]); }
  const idx = [], groups = [], sirenPts = new Map();
  for (const [m, list] of byMat) {
    const mat = g.mats[m] || { color: [200, 200, 200, 255], tex: "" };
    const kind = matKind(mat.color, imv), tex = findTex(mat.tex);
    let texOn = null;
    if (kind.siren != null) {
      texOn = findTex(mat.tex + "_on") || findTex(mat.tex + "on");
      sid(kind.siren).mats++;
      const pts = []; for (let k = 0; k < list.length; k += 3) { const v = list[k] * 3; pts.push([g.pos[v], g.pos[v + 1], g.pos[v + 2]]); }
      sirenPts.set(kind.siren, (sirenPts.get(kind.siren) || []).concat(pts));
    }
    const blend = mat.color[3] < 250 || !!(tex && tex.alpha);
    groups.push({ start: idx.length, count: list.length, mat, kind, tex, texOn, blend, glass: mat.color[3] < 250 });
    for (const v of list) idx.push(v);
  }
  const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, groups, frame, posArr: g.pos, sirenPts, bufs: bufs.concat([ib]) };
}
function disposeScene(s) {
  if (!s) return;
  const all = s.parts.concat(s.wheel ? [s.wheel.part] : []);
  for (const p of all) { gl.deleteVertexArray(p.vao); p.bufs.forEach(b => gl.deleteBuffer(b)); }
  for (const t of s.texCache.values()) if (t) gl.deleteTexture(t.gl);
  if (s.addedParts) for (const ap of s.addedParts.values()) { gl.deleteVertexArray(ap.part.vao); ap.part.bufs.forEach(b => gl.deleteBuffer(b)); }
}
// world matrices, with rotator dummies spinning their children
function computeWorld(s, t) {
  const rot = new Map();
  if (cfg && curState) for (const [id, r] of stateEntries(curState)) { const e = withRef(r.e); if (e.type === "rotator" && sirenOn) { const info = s.sirenMap.get(id); if (info) for (const f of info.dummies) rot.set(f, rotatorAngle(e, t)); } }
  const W = new Array(s.frames.length);
  const get = i => {
    if (W[i]) return W[i];
    const f = s.frames[i]; let m = s.local[i];
    if (f.parent >= 0 && f.parent !== i) { let pm = get(f.parent); if (rot.has(f.parent)) pm = M4.mul(pm, M4.rotZ(rot.get(f.parent))); m = M4.mul(pm, m); }
    return (W[i] = m);
  };
  for (let i = 0; i < s.frames.length; i++) get(i);
  s.world = W;
}

// camera
const cam = { yaw: 200, pitch: 14, dist: 7, target: [0, 0, 0.5] };
function rearView() { if (!scene) return; const b = scene.bounds; cam.target = b.c.slice(); cam.target[2] = b.c[2] + 0.1; cam.dist = b.r * 2.1; cam.yaw = 205; cam.pitch = 13; }
function eye() { const y = cam.yaw * Math.PI / 180, p = cam.pitch * Math.PI / 180; return [cam.target[0] + cam.dist * Math.cos(p) * Math.sin(y), cam.target[1] + cam.dist * Math.cos(p) * Math.cos(y), cam.target[2] + cam.dist * Math.sin(p)]; }
let VP = null, V = null, P = null;

function sirenFrameStates() {
  const st = new Map();
  if (!cfg || !curState) return st;
  for (const [id, r] of stateEntries(curState)) { const ev = evalSiren(r.e, simT); st.set(id, { on: sirenOn && ev.on, color: ev.color, e: ev.e }); }
  return st;
}

function draw() {
  const dpr = window.devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
  gl.viewport(0, 0, canvas.width, canvas.height);
  const bg = night ? [0.035, 0.04, 0.055] : [0.55, 0.6, 0.66];
  gl.clearColor(bg[0], bg[1], bg[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  if (!scene) return;
  const e = eye();
  P = M4.persp(40 * Math.PI / 180, w / Math.max(1, h), 0.05, 200); V = M4.lookAt(e, cam.target, [0, 0, 1]); VP = M4.mul(P, V);
  computeWorld(scene, simT);
  const st = sirenFrameStates();
  gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
  const u = meshProg.u; gl.useProgram(meshProg.p);
  gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform3fv(u.uEye, e);
  gl.uniform1f(u.uAmb, night ? 0.13 : 0.5); gl.uniform1f(u.uDif, night ? 0.22 : 0.62);
  gl.uniform1i(u.uTex, 0); gl.activeTexture(gl.TEXTURE0);
  const p1 = hexRgb($("paint1").value), p2 = hexRgb($("paint2").value);
  const drawPart = (part, M, pass) => {
    gl.uniformMatrix4fv(u.uM, false, M); gl.bindVertexArray(part.vao);
    for (const g of part.groups) {
      if ((pass === 1) !== g.blend) continue;
      if (g.kind.siren != null && lensGone(g.kind.siren)) continue;
      let col = g.mat.color.map(v => v / 255), tex = g.tex, unlit = 0, emis = [0, 0, 0];
      const k = g.kind;
      if (k.paint === 1) col = [...p1.map(v => v / 255), 1];
      else if (k.paint === 2) col = [...p2.map(v => v / 255), 1];
      else if (k.paint) col = [0.75, 0.75, 0.75, 1];
      else if (k.light) col = [1, 1, 1, col[3]];
      else if (k.siren != null) {
        const s = st.get(k.siren);
        if (s && s.on) { col = [s.color[0] / 255, s.color[1] / 255, s.color[2] / 255, 1]; tex = g.texOn || g.tex; unlit = 1; emis = col.slice(0, 3).map(v => v * (night ? 0.35 : 0.12)); }
        else { const off = s && s.e && s.e.color_off ? resolveColor(s.e.color_off) : [235, 235, 235]; col = [off[0] / 255, off[1] / 255, off[2] / 255, 1]; }
      }
      if (sel.size && k.siren != null && sel.has(k.siren) && !(st.get(k.siren) || {}).on) emis = [0.06, 0.09, 0.16];
      gl.uniform4fv(u.uCol, col); gl.uniform3fv(u.uEmis, emis); gl.uniform1f(u.uUnlit, unlit);
      gl.uniform1f(u.uAlphaRef, pass === 1 ? 0.01 : 0.5);
      if (tex) { gl.bindTexture(gl.TEXTURE_2D, tex.gl); gl.uniform1i(u.uHasTex, 1); } else gl.uniform1i(u.uHasTex, 0);
      gl.drawElements(gl.TRIANGLES, g.count, gl.UNSIGNED_INT, g.start * 4);
    }
  };
  for (const pass of [0, 1]) {
    if (pass === 1) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); }
    for (const part of scene.parts) drawPart(part, scene.world[part.frame], pass);
    if (scene.addedParts) for (const [id, ap] of scene.addedParts) { const a = anchorOf(id); if (!a) continue; const M = M4.id(); M[12] = a[0]; M[13] = a[1]; M[14] = a[2]; drawPart(ap.part, M, pass); }
    if (scene.wheel) for (const wd of scene.wheels) { let M = scene.world[wd.frame]; if (wd.mirror) M = M4.mul(M, M4.scaleX(-1)); M = M4.mul(M, scene.local[scene.wheel.frame]); drawPart(scene.wheel.part, M, pass); }
  }
  gl.bindVertexArray(null);
  // coronas + ground shadows (additive)
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
  const g = glowProg.u; gl.useProgram(glowProg.p); gl.uniformMatrix4fv(g.uV, false, V); gl.uniformMatrix4fv(g.uP, false, P);
  gl.bindVertexArray(quadVao);
  for (const [id, s] of st) {
    if (!s.on || dummyGone(id)) continue;
    const info = scene.sirenMap.get(id); if (!info) continue;
    const a = clamp(s.color[3] / 255, 0, 1) * (night ? 1.6 : 0.9);
    const size = (s.e.size == null ? 0.6 : +s.e.size) * 0.55 * glow;
    const tex = (s.e.texture || (s.e.corona && s.e.corona.texture) || "").toLowerCase();
    const type = s.e.type || "directional"; let fang = facingAngle(id);
    if (fang != null && type === "inversed-directional") fang += 180;
    if (fang != null && type === "rotator") fang += rotatorAngle(s.e, simT);
    for (const f of (info.added ? [-1] : info.dummies)) {
      const pos = f < 0 ? anchorOf(id) : M4.xf(scene.world[f], [0, 0, 0]); if (!pos) continue;
      let mul = 1;
      if (fang != null && type !== "non-directional" && $("cCone").checked) {   // ModelExtras: visible only within ±radius/2, cosine fade
        const r = fang * Math.PI / 180, ld = [-Math.sin(r), Math.cos(r)], vx = e[0] - pos[0], vy = e[1] - pos[1], vl = Math.hypot(vx, vy) || 1;
        const off = Math.acos(clamp((ld[0] * vx + ld[1] * vy) / vl, -1, 1)) * 180 / Math.PI, cut = (s.e.radius == null ? 180 : +s.e.radius) / 2;
        if (off >= cut) continue; mul = Math.cos(off / cut * Math.PI / 2);
      }
      gl.uniform4f(g.uC, s.color[0] / 255, s.color[1] / 255, s.color[2] / 255, a * mul);
      if (tex !== "none" && size > 0) { gl.uniform1i(g.uGround, 0); gl.uniform3fv(g.uPos, pos); gl.uniform1f(g.uSize, size); gl.drawArrays(gl.TRIANGLES, 0, 6); }
      const sh = s.e.shadow && +s.e.shadow.size;
      if (sh > 0) { gl.uniform1i(g.uGround, 1); gl.uniform3fv(g.uPos, [pos[0], pos[1], scene.ground + 0.01]); gl.uniform1f(g.uSize, sh); gl.uniform4f(g.uC, s.color[0] / 255, s.color[1] / 255, s.color[2] / 255, night ? 1 : 0.4); gl.drawArrays(gl.TRIANGLES, 0, 6); }
    }
  }
  gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(null);
  drawFacing(st);
  updateLabels(st);
}
