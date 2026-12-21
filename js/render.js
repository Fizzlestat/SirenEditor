"use strict";
// WebGL2 renderer: shaders, buffers and camera.

// ---------------------------------------------------------------- WebGL renderer
const canvas = $("gl");
const gl = canvas.getContext("webgl2", { antialias: true, alpha: false });
function compile(vs, fs) {
  const p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh)); gl.attachShader(p, sh); }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const nm = gl.getActiveUniform(p, i).name; u[nm] = gl.getUniformLocation(p, nm); }
  return { p, u };
}
const meshProg = compile(`#version 300 es
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec2 aT;
uniform mat4 uM, uVP; out vec3 vN; out vec2 vT; out vec3 vW;
void main(){ vec4 w=uM*vec4(aP,1.); vW=w.xyz; vN=mat3(uM)*aN; vT=aT; gl_Position=uVP*w; }`,
`#version 300 es
precision highp float; precision highp int; in vec3 vN; in vec2 vT; in vec3 vW;
uniform sampler2D uTex; uniform int uHasTex; uniform vec4 uCol; uniform vec3 uEmis; uniform float uUnlit, uAmb, uDif, uAlphaRef; uniform vec3 uEye;
out vec4 o;
void main(){
  vec4 t = uHasTex==1 ? texture(uTex,vT) : vec4(1.);
  vec4 c = t*uCol; if(c.a<uAlphaRef) discard;
  vec3 n=normalize(vN); vec3 v=normalize(uEye-vW); if(dot(n,v)<0.) n=-n;
  vec3 L=normalize(vec3(.35,-.5,.8)); float d=max(dot(n,L),0.);
  float sp=pow(max(dot(n,normalize(L+v)),0.),40.)*.25;
  float f=pow(1.-max(dot(n,v),0.),3.)*.18;
  vec3 lit=c.rgb*(uAmb+uDif*d)+(sp+f)*uDif;
  o=vec4(mix(lit,c.rgb,uUnlit)+uEmis, c.a);
}`);
const glowProg = compile(`#version 300 es
layout(location=0) in vec2 aQ; uniform vec3 uPos; uniform float uSize; uniform int uGround; uniform mat4 uV, uP; out vec2 q;
void main(){ q=aQ;
  if(uGround==1){ gl_Position=uP*uV*vec4(uPos+vec3(aQ*uSize,0.),1.); return; }
  vec4 vp=uV*vec4(uPos,1.); vp.xyz+=normalize(-vp.xyz)*.12; vp.xy+=aQ*uSize; gl_Position=uP*vp; }`,
`#version 300 es
precision highp float; precision highp int; in vec2 q; uniform vec4 uC; uniform int uGround; out vec4 o;
void main(){ float r=length(q); float a;
  if(uGround==1) a=pow(max(0.,1.-r),2.)*.55;
  else { a=exp(-r*r*9.)*1.1 + exp(-r*r*2.2)*.35 + max(0.,1.-abs(q.y)*28.)*max(0.,1.-abs(q.x))*.45 + max(0.,1.-abs(q.x)*28.)*max(0.,1.-abs(q.y))*.25; }
  o=vec4(uC.rgb*a*uC.a,1.); }`);
const quadBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
const quadVao = gl.createVertexArray(); gl.bindVertexArray(quadVao); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
const groundGeo = (() => { const v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null); return v; })();

function uploadTex(t) {
  const tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, t.w, t.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, t.rgba);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return tx;
}

const LIGHT_COLS = new Set(["255,175,0", "0,255,200", "185,255,0", "255,60,0", "184,255,0", "255,59,0", "255,173,0", "0,255,198", "183,255,0", "255,58,0", "182,255,0", "255,57,0", "181,255,0", "255,56,0", "255,174,0", "0,255,199"]);
function matKind(c, imv) {
  const [r, g, b] = c;
  if (imv) { if (g === 0 && b === 0 && r >= 240) return { siren: 256 - r }; }
  else if (g === 255 && b === 255 && r > 0 && r < 255) return { siren: r };
  if (r === 60 && g === 255 && b === 0) return { paint: 1 };
  if (r === 255 && g === 0 && b === 175) return { paint: 2 };
  if (r === 0 && g === 255 && b === 255) return { paint: 3 };
  if (r === 255 && g === 0 && b === 255) return { paint: 4 };
  if (LIGHT_COLS.has(r + "," + g + "," + b)) return { light: 1 };
  return {};
}

function buildScene(dff, texDicts, name) {
  const imv = !!(cfg && cfg.sirens && cfg.sirens.imvehft);
  const frames = dff.frames, local = frames.map(M4.frame);
  const texCache = new Map();
  const findTex = (n) => {
    if (!n) return null;
    if (texCache.has(n)) return texCache.get(n);
    let t = null; for (const d of texDicts) if (d && d[n]) { t = d[n]; break; }
    const r = t ? { gl: uploadTex(t), alpha: t.alpha } : null;
    texCache.set(n, r); return r;
  };
  const sirenMap = new Map();                       // id -> {mats:count, dummies:[frameIdx], anchor}
  const sid = id => { if (!sirenMap.has(id)) sirenMap.set(id, { mats: 0, dummies: [], pts: [] }); return sirenMap.get(id); };
  frames.forEach((f, i) => {
    const n = f.name.toLowerCase(); let m = n.match(/^siren_?(\d+)/) || n.match(/^light_em(\d+)/);
    if (m) sid(parseInt(m[1], 10)).dummies.push(i);
  });
  const isHidden = n => /_(dam|vlo|lo)$/i.test(n) || /^chassis_vlo$/i.test(n);
  const parts = [];
  let wheel = null;
  for (const a of dff.atomics) {
    const fr = frames[a.frame], g = dff.geoms[a.geom]; if (!fr || !g) continue;
    if (isHidden(fr.name)) continue;
    const isWheel = /^wheel$/i.test(fr.name) || (/^wheel/i.test(fr.name) && !/dummy/i.test(fr.name));
    const part = makePart(g, findTex, imv, a.frame, sid); part.gi = a.geom;
    if (isWheel) { wheel = { part, frame: a.frame }; continue; }
    parts.push(part);
  }
  const s = { name, frames, local, parts, wheel, sirenMap, sirenIds: [...sirenMap.keys()].sort((a, b) => a - b), texCache, wheels: [] };
  // wheels: draw the single wheel at every wheel dummy, mirrored on the opposite side
  if (wheel) {
    const wf = frames[wheel.frame], ref = wf.parent >= 0 ? frames[wf.parent] : null, refX = ref ? ref.pos[0] : 1;
    frames.forEach((f, i) => { if (/^wheel_.*dummy$/i.test(f.name)) s.wheels.push({ frame: i, mirror: Math.sign(f.pos[0]) !== Math.sign(refX) }); });
    if (!s.wheels.length) s.wheels.push({ frame: wf.parent, mirror: false });
  }
  computeWorld(s, 0);
  // bounds + anchor points for labels
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (const p of parts) {
    const W = s.world[p.frame];
    for (let i = 0; i < p.posArr.length; i += 9) { const v = M4.xf(W, [p.posArr[i], p.posArr[i + 1], p.posArr[i + 2]]); for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], v[k]); mx[k] = Math.max(mx[k], v[k]); } }
    for (const [id, pts] of p.sirenPts) { const W2 = s.world[p.frame]; for (const q of pts) sid(id).pts.push(M4.xf(W2, q)); }
  }
  if (mn[0] > mx[0]) { mn = [-1, -2.5, -1]; mx = [1, 2.5, 1]; }
  s.bounds = { mn, mx, c: [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2], r: Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) / 2 };
  s.ground = mn[2];
  for (const [id, info] of sirenMap) {
    if (info.pts.length) { const c = [0, 0, 0]; for (const q of info.pts) for (let k = 0; k < 3; k++) c[k] += q[k] / info.pts.length; info.matCenter = c; }
  }
  prepMoves(s, dff, imv);
  return s;
}
