"use strict";
// ID labels over the 3D view, mouse and keyboard, playback.

// ---------------------------------------------------------------- labels over the 3D view
const ov = $("ov"), octx = ov.getContext("2d");
function drawFacing(st) {
  const dpr = window.devicePixelRatio || 1, w = ov.clientWidth, h = ov.clientHeight;
  if (ov.width !== Math.round(w * dpr) || ov.height !== Math.round(h * dpr)) { ov.width = Math.round(w * dpr); ov.height = Math.round(h * dpr); }
  octx.setTransform(dpr, 0, 0, dpr, 0, 0); octx.clearRect(0, 0, w, h);
  if (!scene || !$("cFacing").checked) return;
  const L = 0.32;
  for (const id of scene.sirenIds) {
    let ang = facingAngle(id); const a = ang != null && anchorOf(id); if (!a) continue;
    const ent = curState ? entryOf(id) : null, e = ent ? withRef(ent) : {};
    const type = e.type || "directional";
    if (type === "inversed-directional") ang += 180;
    if (type === "rotator" && sirenOn) ang += rotatorAngle(e, simT);
    const dir = d => { const r = d * Math.PI / 180; return [-Math.sin(r), Math.cos(r), 0]; };
    const at = (d, len) => { const v = dir(d); return project([a[0] + v[0] * len, a[1] + v[1] * len, a[2]]); };
    const p0 = project(a), p1 = at(ang, L); if (!p0 || !p1) continue;
    const c = ent ? resolveColor(e.color) : [150, 150, 150], isSel = sel.has(id);
    octx.globalAlpha = ent ? (isSel ? 1 : 0.75) : 0.35;
    octx.strokeStyle = octx.fillStyle = rgbHex(c); octx.lineWidth = isSel ? 2.5 : 1.5;
    if (type === "non-directional") { octx.beginPath(); octx.arc(p0[0], p0[1], 9, 0, Math.PI * 2); octx.stroke(); octx.globalAlpha = 1; continue; }
    if (isSel) {                                     // the cone ModelExtras shows the corona in
      const rad = e.radius == null ? 180 : +e.radius;
      if (rad < 360) { octx.setLineDash([4, 3]); octx.lineWidth = 1.2; for (const s of [-1, 1]) { const q = at(ang + s * rad / 2, L * 0.8); if (q) { octx.beginPath(); octx.moveTo(p0[0], p0[1]); octx.lineTo(q[0], q[1]); octx.stroke(); } } octx.setLineDash([]); octx.lineWidth = 2.5; }
    }
    octx.beginPath(); octx.moveTo(p0[0], p0[1]); octx.lineTo(p1[0], p1[1]); octx.stroke();
    const dx = p1[0] - p0[0], dy = p1[1] - p0[1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, s = isSel ? 9 : 7;
    octx.beginPath(); octx.moveTo(p1[0], p1[1]); octx.lineTo(p1[0] - ux * s - uy * s * 0.55, p1[1] - uy * s + ux * s * 0.55); octx.lineTo(p1[0] - ux * s + uy * s * 0.55, p1[1] - uy * s - ux * s * 0.55); octx.closePath(); octx.fill();
  }
  octx.globalAlpha = 1;
}
const labelEls = new Map();
function anchorOf(id) {
  const info = scene && scene.sirenMap.get(id); if (!info || isGone(id)) return null;
  if (info.added) return added[id] ? addedAnchor(id) : null;
  if (info.dummies.length && !dummyGone(id)) return M4.xf(scene.world[info.dummies[0]], [0, 0, 0]);
  if (!info.matCenter) return null;
  const mv = moves[id] || [0, 0, 0]; return [info.matCenter[0] + mv[0], info.matCenter[1] + mv[1], info.matCenter[2] + mv[2]];
}
function project(p) {
  const x = VP[0] * p[0] + VP[4] * p[1] + VP[8] * p[2] + VP[12], y = VP[1] * p[0] + VP[5] * p[1] + VP[9] * p[2] + VP[13], w = VP[3] * p[0] + VP[7] * p[1] + VP[11] * p[2] + VP[15];
  if (w <= 0.01) return null;
  return [(x / w * 0.5 + 0.5) * canvas.clientWidth, (1 - (y / w * 0.5 + 0.5)) * canvas.clientHeight];
}
function updateLabels(st) {
  const box = $("labels"), show = $("cLabels").checked && scene;
  const ids = scene ? scene.sirenIds : [];
  for (const [id, el] of labelEls) if (!show || !ids.includes(id)) { el.remove(); labelEls.delete(id); }
  if (!show) return;
  // keep labels apart: nudge overlapping ones
  const placed = [];
  for (const id of ids) {
    const a = anchorOf(id), sp = a && project(a);
    let el = labelEls.get(id);
    if (!el) { el = document.createElement("div"); el.className = "lbl"; el.textContent = id; el.dataset.id = id; el.addEventListener("mousedown", ev => { ev.stopPropagation(); ev.preventDefault(); if (moveMode() && ev.button === 0 && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey) startLightDrag(id, ev); else pick(id, ev.ctrlKey || ev.metaKey, ev.shiftKey); }); box.appendChild(el); labelEls.set(id, el); }
    if (!sp) { el.style.display = "none"; continue; }
    let [x, y] = sp;
    for (let it = 0; it < 6; it++) { const hit = placed.find(q => Math.abs(q[0] - x) < 20 && Math.abs(q[1] - y) < 13); if (!hit) break; y = hit[1] - 14; }
    placed.push([x, y]);
    el.style.display = ""; el.style.left = x + "px"; el.style.top = y + "px";
    const s = st.get(id), ent = curState && entryOf(id);
    const c = ent ? resolveColor(withRef(ent).color) : [120, 120, 120];
    el.style.borderColor = rgbHex(c);
    el.style.background = s && s.on ? rgbHex(c) : "rgba(15,17,21,.78)";
    el.style.color = s && s.on && (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) > 150 ? "#000" : "#fff";
    el.classList.toggle("unused", !ent);
    el.classList.toggle("sel", sel.has(id)); el.classList.toggle("moved", !!moves[id]);
    const info = scene.sirenMap.get(id);
    el.title = "Siren " + id + (info.added ? " — new light, added to the .dff on save" : (info.mats ? "" : " — no lens material in the model") + (info.dummies.length ? "" : " — no siren" + id + " dummy, so no corona in game"));
  }
}

// ---------------------------------------------------------------- mouse / keyboard
let drag = null, ldrag = null;
const keysDown = new Set();
const moveMode = () => $("cMove").checked && !!scene;
function nearestLight(mx, my, radius, onlySel) {
  let best = null, bd = radius;
  for (const id of scene.sirenIds) { if (onlySel && !sel.has(id)) continue; const a = anchorOf(id), sp = a && project(a); if (!sp) continue; const d = Math.hypot(sp[0] - mx, sp[1] - my); if (d < bd) { bd = d; best = id; } }
  return best;
}
function startLightDrag(id, ev) {
  const wasSel = sel.has(id);
  if (!wasSel) { sel = new Set([id]); refreshUI(); }
  ldrag = { id, x0: ev.clientX, y0: ev.clientY, base: JSON.parse(JSON.stringify(moves)), targets: moveTargets(id), anchor: anchorOf(id), moved: false, wasSel, ctrl: ev.ctrlKey };
}
function dragDelta(dx, dy) {
  const a = ldrag.anchor, e = eye(), h = canvas.clientHeight || 1;
  const ax = keysDown.has("x") ? [1, 0, 0] : keysDown.has("y") ? [0, 1, 0] : keysDown.has("z") ? [0, 0, 1] : null;
  if (ax) {                                                          // constrained to one axis: follow the axis on screen
    const s0 = project(a), s1 = project([a[0] + ax[0] * 0.1, a[1] + ax[1] * 0.1, a[2] + ax[2] * 0.1]); if (!s0 || !s1) return [0, 0, 0];
    const v = [s1[0] - s0[0], s1[1] - s0[1]], l2 = v[0] * v[0] + v[1] * v[1]; if (l2 < 1) return [0, 0, 0];
    const t = (dx * v[0] + dy * v[1]) / l2 * 0.1; return ax.map(c => c * t);
  }
  const right = [V[0], V[4], V[8]], up = [V[1], V[5], V[9]], fwd = [-V[2], -V[6], -V[10]];
  const depth = (a[0] - e[0]) * fwd[0] + (a[1] - e[1]) * fwd[1] + (a[2] - e[2]) * fwd[2];
  const mpp = 2 * Math.max(0.1, depth) * Math.tan(20 * Math.PI / 180) / h;
  return [0, 1, 2].map(k => (right[k] * dx - up[k] * dy) * mpp);
}
canvas.addEventListener("contextmenu", e => e.preventDefault());
canvas.addEventListener("mousedown", e => {
  if (moveMode() && e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
    const r = canvas.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    const id = nearestLight(mx, my, 16, true) ?? nearestLight(mx, my, 12, false);
    if (id != null) { startLightDrag(id, e); return; }
  }
  drag = { x: e.clientX, y: e.clientY, b: e.button, moved: false }; canvas.style.cursor = "grabbing";
});
window.addEventListener("mouseup", e => {
  if (ldrag) {
    const d = ldrag; ldrag = null;
    if (d.moved) changed({ keepSel: true });
    else if (d.wasSel) pick(d.id, false, false);                     // plain click on a selected light: select just it
    return;
  }
  if (drag && !drag.moved && drag.b === 0 && scene) {
    const r = canvas.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    let best = null, bd = 30;
    for (const id of scene.sirenIds) { const a = anchorOf(id), sp = a && project(a); if (!sp) continue; const d = Math.hypot(sp[0] - mx, sp[1] - my); if (d < bd) { bd = d; best = id; } }
    if (best != null) pick(best, e.ctrlKey || e.metaKey, e.shiftKey);
  }
  drag = null; canvas.style.cursor = "grab";
});
window.addEventListener("mousemove", e => {
  if (ldrag) {
    const dx = e.clientX - ldrag.x0, dy = e.clientY - ldrag.y0;
    if (!ldrag.moved && Math.abs(dx) + Math.abs(dy) < 3) return;
    ldrag.moved = true; moveBy(ldrag.targets, ldrag.base, dragDelta(dx, dy)); return;
  }
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true;
  drag.x = e.clientX; drag.y = e.clientY;
  if (drag.b === 0) { cam.yaw += dx * 0.4; cam.pitch = clamp(cam.pitch + dy * 0.3, -85, 85); }
  else {
    const y = cam.yaw * Math.PI / 180, k = cam.dist * 0.0016;
    const right = [Math.cos(y), -Math.sin(y), 0];
    cam.target[0] -= right[0] * dx * k; cam.target[1] -= right[1] * dx * k; cam.target[2] += dy * k;
  }
});
canvas.addEventListener("wheel", e => { e.preventDefault(); cam.dist = clamp(cam.dist * Math.pow(1.0012, e.deltaY), 0.4, 60); }, { passive: false });

function inField(e) { const t = e.target; return t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT") && t.type !== "checkbox" && t.type !== "range"; }
window.addEventListener("keyup", e => keysDown.delete(e.key.toLowerCase()));
window.addEventListener("blur", () => keysDown.clear());
window.addEventListener("keydown", e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); save(); return; }
  if (inField(e)) return;
  if (/^[xyz]$/i.test(e.key) && !e.ctrlKey) { keysDown.add(e.key.toLowerCase()); return; }
  if (e.key.toLowerCase() === "f" && !e.ctrlKey && sel.size) { turnLights(180); return; }
  if (e.key.toLowerCase() === "n" && !e.ctrlKey && scene) { newLight(); return; }
  if (e.key.toLowerCase() === "g" && !e.ctrlKey && scene) { $("cMove").checked = !$("cMove").checked; moveModeChanged(); return; }
  if (e.key === "Escape" && ldrag) { const d = ldrag; ldrag = null; moves = d.base; applyMoves(); updatePosFields(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a" && cfg) { e.preventDefault(); sel = new Set(stateEntries(curState).keys()); refreshUI(); return; }
  if (!cfg) return;
  if (e.key === " ") { e.preventDefault(); togglePlay(); }
  else if (e.key === "Home") restart();
  else if (e.key.toLowerCase() === "h") toggleSiren();
  else if (e.key.toLowerCase() === "r") { const n = stateNames(); if (n.length) { const i = n.indexOf(curState); selectState(n[(i + (e.shiftKey ? -1 : 1) + n.length) % n.length]); } }
  else if (/^[1-9]$/.test(e.key) && !e.ctrlKey) { const n = stateNames(); const i = +e.key - 1; if (n[i]) selectState(n[i]); }
  else if (e.key === "Escape") { sel.clear(); refreshUI(); }
  else if (e.key === "Delete" && sel.size) { if (e.shiftKey && scene) deleteLights([...sel], "all"); else removeFromState([...sel]); }
});

function pick(id, add, range) {
  if (range && sel.size) { const ids = allIds(), last = [...sel].pop(), a = ids.indexOf(last), b = ids.indexOf(id); for (let i = Math.min(a, b); i <= Math.max(a, b); i++) sel.add(ids[i]); }
  else if (add) { sel.has(id) ? sel.delete(id) : sel.add(id); }
  else sel = new Set([id]);
  refreshUI();
}

// ---------------------------------------------------------------- playback
let lastFrame = performance.now();
function loop(now) {
  const dt = Math.min(100, now - lastFrame); lastFrame = now;
  if (playing && sirenOn) simT += dt * speed;
  try { draw(); drawTimeline(); } catch (err) { console.error(err); }
  requestAnimationFrame(loop);
}
function togglePlay() { playing = !playing; $("bPlay").textContent = playing ? "Pause" : "Play"; }
function restart() { simT = 0; }
function toggleSiren() { sirenOn = !sirenOn; if (sirenOn) simT = 0; $("bSiren").textContent = sirenOn ? "Lights ON" : "Lights OFF"; }
