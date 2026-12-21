"use strict";
// Timeline, editing operations and the side panel tabs.

// ---------------------------------------------------------------- timeline
const tl = $("tl"), tctx = tl.getContext("2d");
const ROW = 18, LBL = 74;
let tlRows = [];
function drawTimeline() {
  const wrap = $("tlwrap"), dpr = window.devicePixelRatio || 1, W = wrap.clientWidth;
  if (!cfg || !curState) { tl.height = 0; return; }
  const used = stateEntries(curState);
  tlRows = $("tlAll").checked ? allIds() : [...used.keys()].sort((a, b) => a - b);
  const H = Math.max(tlRows.length * ROW + 22, 40);
  if (tl.width !== Math.round(W * dpr) || tl.height !== Math.round(H * dpr)) { tl.width = Math.round(W * dpr); tl.height = Math.round(H * dpr); tl.style.height = H + "px"; }
  const c = tctx; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
  const win = +$("tlWin").value, t0 = Math.max(0, simT - win * 0.25), tw = W - LBL - 8, step = Math.max(1, win / tw);
  // ruler
  c.fillStyle = "#8a92a2"; c.font = "10px Segoe UI"; c.strokeStyle = "#30353f";
  const tick = win <= 1000 ? 100 : win <= 2000 ? 250 : win <= 4000 ? 500 : 1000;
  for (let t = Math.ceil(t0 / tick) * tick; t < t0 + win; t += tick) { const x = LBL + (t - t0) / win * tw; c.beginPath(); c.moveTo(x, 14); c.lineTo(x, H); c.stroke(); c.fillText((t / 1000).toFixed(tick < 1000 ? (tick < 250 ? 1 : 2) : 0) + "s", x + 2, 10); }
  tlRows.forEach((id, r) => {
    const y = 18 + r * ROW, ent = used.get(id), isSel = sel.has(id);
    if (isSel) { c.fillStyle = "rgba(76,141,255,.16)"; c.fillRect(0, y - 1, W, ROW); }
    c.fillStyle = ent ? "#e4e7ec" : "#5d6472"; c.font = (isSel ? "600 " : "") + "11px Segoe UI";
    c.fillText("Siren " + id, 6, y + 12);
    if (!ent) { c.fillStyle = "#5d6472"; c.fillText("not in this state — click to add", LBL + 6, y + 12); return; }
    const e = withRef(ent.e);
    const sw = resolveColor(e.color); c.fillStyle = rgbHex(sw); c.fillRect(LBL - 14, y + 4, 9, 9);
    c.fillStyle = "#23272f"; c.fillRect(LBL, y + 2, tw, ROW - 5);
    let prev = null, xs = 0;
    for (let px = 0; px <= tw; px++) {
      const t = t0 + px * step, on = patternOn(e, t), col = on ? rgbHex(colorAt(e, t)) : null;
      if (col !== prev || px === tw) { if (prev) { c.fillStyle = prev; c.fillRect(LBL + xs, y + 2, px - xs, ROW - 5); } prev = col; xs = px; }
    }
  });
  const x = LBL + (simT - t0) / win * tw;
  c.strokeStyle = "#fff"; c.lineWidth = 1; c.beginPath(); c.moveTo(x, 12); c.lineTo(x, H); c.stroke();
  c.fillStyle = "#fff"; c.fillText((simT / 1000).toFixed(2) + "s", Math.min(x + 3, W - 40), H - 3 > 30 ? 22 : 10);
}
tl.addEventListener("mousedown", e => {
  const r = tl.getBoundingClientRect(), row = Math.floor((e.clientY - r.top - 18) / ROW);
  const id = tlRows[row]; if (id == null) return;
  if (!entryOf(id) && e.clientX - r.left > LBL) { addToState([id]); sel = new Set([id]); refreshUI(); return; }
  pick(id, e.ctrlKey || e.metaKey, e.shiftKey);
});

// ---------------------------------------------------------------- editing operations
function ensureEntry(id) {
  const s = statesObj()[curState]; const r = stateEntries(curState).get(id);
  if (r) return r.e;
  const refs = Object.keys((cfg.sirens.references && cfg.sirens.references.colors) || {});
  return (s[String(id)] = { color: refs[0] || [255, 255, 255, 255], pattern: [250, 250], state: 1 });
}
function addToState(ids) { for (const id of ids) ensureEntry(id); changed(); }
function removeFromState(ids) { const s = statesObj()[curState]; for (const id of ids) { const r = stateEntries(curState).get(id); if (r) delete s[r.key]; } changed(); }
function editSel(fn) { if (!curState) return; for (const id of sel) fn(ensureEntry(id), id); changed({ keepSel: true }); }
function setOrDelete(o, k, v) { if (v === undefined || v === "" || v === null || (typeof v === "number" && isNaN(v))) delete o[k]; else o[k] = v; }

function parsePatternText(txt) {
  txt = txt.trim(); if (!txt) return [];
  const ok = v => typeof v === "number" ? v >= 0 : Array.isArray(v) && v.every(x => typeof x === "number" && x >= 0);
  let j = null;
  if (txt.startsWith("[[") || (txt.startsWith("[") && txt.indexOf("]") === txt.length - 1)) { try { j = JSON.parse(txt); } catch (e) { j = null; } }
  if (!Array.isArray(j) || !j.every(ok)) j = JSON.parse("[" + txt + "]");
  if (!Array.isArray(j) || !j.every(ok)) throw new Error("Use numbers in ms, e.g. 220, 130  or  [3, 50, 50], 300");
  return j;
}
const patternText = p => (Array.isArray(p) ? p : []).map(v => Array.isArray(v) ? "[" + v.join(", ") + "]" : v).join(", ");

const PRESETS = [
  ["Steady", [], 1], ["Slow 500", [500, 500]], ["Flash 250", [250, 250]], ["Fast 120", [120, 120]], ["Strobe 60", [60, 60]],
  ["Double", [60, 60, 60, 320]], ["Triple", [50, 50, 50, 50, 50, 250]], ["Quad", [40, 40, 40, 40, 40, 40, 40, 220]],
  ["Wig-wag", [400, 400]], ["Blip", [30, 470]],
];

// ---------------------------------------------------------------- UI: states
function selectState(name) { curState = name; refreshUI(); }
$("stateList").addEventListener("change", e => selectState(e.target.value));
$("stateQuick").addEventListener("change", e => selectState(e.target.value));
$("sNew").onclick = () => {
  if (!cfg) return; const n = stateNames().length + 1;
  const name = prompt("Name of the new state (keep the number prefix so ModelExtras orders it):", n + ". new state"); if (!name) return;
  if (statesObj()[name]) return alert("A state with that name already exists.");
  statesObj()[name] = {}; curState = name; changed();
};
$("sDup").onclick = () => {
  if (!curState) return; const n = stateNames().length + 1;
  const name = prompt("Name for the copy:", n + ". " + curState.replace(/^\d+\.\s*/, "") + " copy"); if (!name) return;
  if (statesObj()[name]) return alert("A state with that name already exists.");
  statesObj()[name] = JSON.parse(JSON.stringify(statesObj()[curState])); curState = name; changed();
};
$("sRen").onclick = () => {
  if (!curState) return; const name = prompt("Rename state:", curState); if (!name || name === curState) return;
  if (statesObj()[name]) return alert("A state with that name already exists.");
  const all = statesObj(), copy = {}; for (const k of Object.keys(all)) copy[k === curState ? name : k] = all[k];
  cfg.sirens.states = copy; curState = name; changed();
};
$("sDel").onclick = () => {
  if (!curState || !confirm('Delete state "' + curState + '"?')) return;
  delete statesObj()[curState]; curState = stateNames()[0] || null; changed();
};
$("stSound").addEventListener("change", e => { if (!curState) return; setOrDelete(statesObj()[curState], "sound", e.target.value.trim() || undefined); changed(); });
$("stPaint").addEventListener("change", e => { if (!curState) return; setOrDelete(statesObj()[curState], "paintjob", e.target.value === "" ? undefined : +e.target.value); changed(); });

// ---------------------------------------------------------------- UI: selected light(s)
function renderSel() {
  const box = $("selBox"), ids = [...sel].sort((a, b) => a - b);
  if (!cfg || !curState) { $("selTitle").textContent = "Light"; box.innerHTML = '<div class="note">' + (cfg ? "Create a state first." : "Load a vehicle first.") + "</div>"; return; }
  if (!ids.length) { $("selTitle").textContent = "Light"; box.innerHTML = '<div class="note">Select a light in the 3D view or the timeline. Ctrl-click adds to the selection, Ctrl+A selects every light in this state; changes then apply to all of them.</div>'; return; }
  $("selTitle").textContent = ids.length === 1 ? "Siren " + ids[0] : ids.length + " lights: " + ids.join(", ");
  const used = ids.filter(id => entryOf(id)), first = used.length ? entryOf(used[0]) : null;
  const info = ids.map(id => scene && scene.sirenMap.get(id));
  let h = "";
  if (ids.length === 1) {
    const i = info[0];
    const parts = [];
    parts.push(i && i.mats ? '<span class="ok">lens material ✓</span>' : '<span class="warn">no lens material in model</span>');
    parts.push(i && i.dummies.length ? '<span class="ok">dummy ✓</span>' : '<span class="warn">no siren' + ids[0] + ' dummy (no corona)</span>');
    h += '<div class="note">' + parts.join(" · ") + "</div>";
  }
  const a0 = anchorOf(ids[0]);
  if (a0) {
    const sh = ids.reduce((n, id) => n + ((scene.sirenMap.get(id) || {}).shared || 0), 0);
    h += `<h3>Position</h3><div class="row"><label>${ids.length > 1 ? "Siren " + ids[0] + " at" : "X · Y · Z (m)"}</label>` +
      ["pX", "pY", "pZ"].map((k, i) => `<input type="number" id="${k}" step="0.01" value="${a0[i].toFixed(3)}" style="width:76px" title="${["X: + is right", "Y: + is forward", "Z: + is up"][i]}">`).join("") + `</div>
      <div class="row"><label></label><button class="small" id="pReset" ${ids.some(id => moves[id]) ? "" : "disabled"}>Reset position</button><span class="note">X right · Y forward · Z up${ids.length > 1 ? " · moves all selected by the same amount" : ""}</span></div>` +
      (sh ? `<div class="note warn">${sh} lens vertices are joined to other parts of the mesh; those stay where they are.</div>` : "");
  }
  const fa = scene ? facingAngle(ids[0]) : null;
  if (fa != null) {
    const dirName = d => ["forward", "forward-left", "left", "back-left", "back", "back-right", "right", "forward-right"][Math.round(normDeg(d) / 45) % 8];
    h += `<div class="row" style="flex-wrap:wrap"><label>Facing</label><b>${normDeg(fa)}°</b>&nbsp;<span class="note">(${dirName(fa)})</span>
      <button class="small" id="tFlip" title="Turn the dummy 180° (F). Only the dummy turns, not the lens">Turn 180°</button>
      <button class="small" id="tL" title="Turn 90° left">⟲ 90°</button><button class="small" id="tR" title="Turn 90° right">⟳ 90°</button></div>`;
  }
  const newIds = ids.filter(id => added[id]);
  if (newIds.length) {
    const L = added[newIds[0]];
    h += `<h3>New light</h3><div class="note">Added in this editor: Save writes a <code>siren${newIds[0]}</code> dummy${L.lens ? " and its lens" : ""} into the .dff.</div>
      <div class="row"><label>Lens</label><label><input type="checkbox" id="nLens" ${L.lens ? "checked" : ""}> add a lens mesh</label></div>` +
      (L.lens ? `<div class="row"><label>Lens size (cm)</label><input type="number" id="nW" step="0.5" min="1" value="${+(L.w * 100).toFixed(1)}" style="width:62px" title="width"> × <input type="number" id="nH" step="0.5" min="1" value="${+(L.h * 100).toFixed(1)}" style="width:62px" title="height"></div>
      <div class="row"><label>Lens faces</label><select id="nFace">${Object.keys(FACES).map(f => `<option ${L.face === f ? "selected" : ""}>${f}</option>`).join("")}</select></div>` : "");
  }
  if (scene && ids.some(id => scene.sirenMap.has(id))) {
    const grp = m => ids.filter(id => removed[id] === m), live = ids.filter(id => scene.sirenMap.has(id) && !removed[id]);
    const both = live.some(id => { const i = scene.sirenMap.get(id); return i.dummies.length && i.mats; });
    const msgs = [["all", "Deleted (lens + dummy)"], ["lens", "Lens deleted, dummy kept"], ["dummy", "Dummy deleted, lens kept"]].filter(([m]) => grp(m).length).map(([m, t]) => t + ": " + grp(m).join(", "));
    h += "<h3>In the model</h3>";
    if (msgs.length) h += `<div class="note warn">${msgs.join(" · ")}. Saving writes this into the .dff.</div><div class="row"><label></label><button class="small" id="dRestore">Restore</button></div>`;
    if (live.length) h += `<div class="row"><label></label><button class="small" id="dAll" title="Removes the lens and the siren dummy from the .dff when you save, and the light from every state">Delete light</button>` +
      (both ? `<button class="small" id="dLens" title="Removes only the lens mesh. The dummy stays, so the corona and ground light still flash as set in the config">Delete lens only</button><button class="small" id="dDummy" title="Removes only the siren dummy: the lens still lights up, but with no corona or ground light">Delete dummy only</button>` : "") + "</div>";
  }
  h += `<div class="row"><label>In this state</label><label><input type="checkbox" id="fUsed" ${used.length === ids.length ? "checked" : ""}> ${used.length === ids.length ? "yes" : used.length ? used.length + " of " + ids.length : "no"}</label></div>`;
  if (!used.length) { box.innerHTML = h; bindSel(); return; }
  const e = first, refs = Object.keys((cfg.sirens.references && cfg.sirens.references.colors) || {});
  const isRef = typeof e.color === "string" && refs.includes(e.color), rc = resolveColor(e.color);
  h += `<h3>Colour</h3><div class="row"><label>Colour</label><select id="fColRef"><option value="">Custom…</option>${refs.map(r => `<option ${isRef && e.color === r ? "selected" : ""}>${esc(r)}</option>`).join("")}</select>
        <input type="color" id="fCol" value="${rgbHex(rc)}" ${isRef ? "disabled" : ""}> <span class="note">alpha</span><input type="number" id="fAlpha" min="0" max="255" value="${rc[3]}" style="width:58px" ${isRef ? "disabled" : ""}></div>`;
  if (!isRef) h += `<div class="row"><label></label><button class="small" id="fMakeRef">Save as named colour…</button></div>`;
  h += `<div class="row"><label>Off colour</label><input type="color" id="fOff" value="${e.color_off ? rgbHex(resolveColor(e.color_off)) : "#ebebeb"}"><label class="note"><input type="checkbox" id="fOffOn" ${e.color_off ? "checked" : ""}> custom lens tint when off</label></div>`;
  h += `<h3>Flash pattern</h3>
    <div class="row"><label>Starts</label><label><input type="radio" name="fState" value="1" ${isOnState(e.state) ? "checked" : ""}> on</label><label><input type="radio" name="fState" value="0" ${!isOnState(e.state) ? "checked" : ""}> off</label>
      <button class="small" id="fInvert" title="Swap on/off so the light flashes opposite to now (alternating sides)">Invert</button></div>
    <div class="row"><label>Pattern (ms)</label><input type="text" id="fPat" style="flex:1" value="${esc(patternText(e.pattern))}" placeholder="empty = steady"></div>
    <div class="row"><label></label><span id="fPatInfo" class="note"></span></div>
    <div class="chips" style="margin-left:92px">${PRESETS.map((p, i) => `<button data-pre="${i}">${p[0]}</button>`).join("")}</div>
    <div class="row"><label>Delay (ms)</label><input type="number" id="fDelay" min="0" step="10" value="${e.delay ?? ""}" placeholder="0"><span class="note">off for this long after switch-on, shifts the pattern</span></div>`;
  h += `<h3>Corona</h3>
    <div class="row"><label>Size</label><input type="number" id="fSize" step="0.05" min="0" value="${e.size ?? ""}" placeholder="0.6"><label>Texture</label><select id="fTex">${["", "shinystar", "torus", "headlightline", "none"].map(t => `<option value="${t}" ${(e.texture || "") === t ? "selected" : ""}>${t || "default"}</option>`).join("")}</select></div>
    <div class="row"><label>Type</label><select id="fType">${["", "directional", "inversed-directional", "non-directional", "rotator"].map(t => `<option value="${t}" ${(e.type || "") === t ? "selected" : ""}>${t || "default (directional)"}</option>`).join("")}</select></div>
    <div class="row"><label>Radius (°)</label><input type="number" id="fRadius" step="10" min="0" max="360" value="${e.radius ?? ""}" placeholder="180"><label>Inertia</label><input type="number" id="fInertia" step="0.1" min="0" max="1" value="${e.inertia ?? ""}" placeholder="0"></div>
    <div class="row"><label>Ground light</label><input type="number" id="fShadow" step="0.1" min="0" value="${e.shadow && e.shadow.size != null ? e.shadow.size : ""}" placeholder="0"><span class="note">shadow size, 0 = none</span></div>`;
  if (e.type === "rotator") {
    const r = e.rotator || {};
    h += `<h3>Rotator</h3><div class="row"><label>Direction</label><select id="rDir">${["clockwise", "counter-clockwise", "switch"].map(d => `<option ${(r.direction || "clockwise") === d ? "selected" : ""}>${d}</option>`).join("")}</select><select id="rType">${["linear", "ease"].map(d => `<option ${(r.type || "linear") === d ? "selected" : ""}>${d}</option>`).join("")}</select></div>
      <div class="row"><label>Time (ms)</label><input type="number" id="rTime" value="${r.time ?? 1000}"><label>Sweep °</label><input type="number" id="rRad" value="${r.radius ?? 360}"></div>
      <div class="row"><label>Offset °</label><input type="number" id="rOff" value="${r.offset ?? 0}"></div>`;
  }
  const known = new Set(["color", "color_off", "pattern", "state", "delay", "size", "texture", "type", "radius", "inertia", "shadow", "rotator"]);
  const extra = {}; for (const k of Object.keys(e)) if (!known.has(k)) extra[k] = e[k];
  if (e.shadow) { const sh = Object.assign({}, e.shadow); delete sh.size; if (Object.keys(sh).length) extra.shadow = sh; }
  h += `<h3>Other keys</h3><textarea id="fExtra" rows="3" spellcheck="false" placeholder='e.g. "pointlight": false, "colors": [[500, "Rojo"], [500, "Azul"]]'>${esc(Object.keys(extra).length ? JSON.stringify(extra, null, 1).slice(1, -1).trim() : "")}</textarea>
    <div class="row"><button class="small" id="fExtraApply">Apply</button><span id="fExtraErr" class="bad note"></span></div>`;
  if (ids.length > 1) h += '<div class="note">Showing the values of siren ' + used[0] + "; a change you make is written to all " + ids.length + " selected lights.</div>";
  box.innerHTML = h;
  bindSel(e);
}
function patInfo(e) {
  const p = flatPattern(e.pattern), tot = p.reduce((a, b) => a + b, 0);
  if (!p.length) return isOnState(e.state) ? "steady on" : "always off (empty pattern, starts off)";
  let on = 0; p.forEach((v, i) => { if ((i % 2 === 0) === isOnState(e.state)) on += v; });
  return `cycle ${tot} ms (${(1000 / Math.max(1, tot)).toFixed(2)} per s), on ${Math.round(on / Math.max(1, tot) * 100)}%` + (p.length % 2 ? " · odd count: last and first steps merge" : "");
}
function bindSel(e) {
  const q = id => $(id);
  if (q("pX")) {
    const ids = [...sel].sort((a, b) => a - b);
    ["pX", "pY", "pZ"].forEach((k, i) => q(k).onchange = ev => {
      const v = parseFloat(ev.target.value), a = anchorOf(ids[0]); if (isNaN(v) || !a) return;
      const d = [0, 0, 0]; d[i] = v - a[i]; moveBy(moveTargets(ids[0]), JSON.parse(JSON.stringify(moves)), d); changed({ keepSel: true });
    });
    q("pReset").onclick = () => { for (const [id] of moveTargets(ids[0])) delete moves[id]; applyMoves(); changed({ keepSel: true }); };
  }
  if (q("tFlip")) { q("tFlip").onclick = () => turnLights(180); q("tL").onclick = () => turnLights(90); q("tR").onclick = () => turnLights(-90); }
  const editNew = fn => { for (const id of sel) if (added[id]) fn(added[id]); applyMoves(); changed({ keepSel: true }); };
  if (q("nLens")) q("nLens").onchange = ev => editNew(L => { L.lens = ev.target.checked; });
  if (q("nW")) { q("nW").onchange = ev => editNew(L => { L.w = Math.max(0.01, +ev.target.value / 100); }); q("nH").onchange = ev => editNew(L => { L.h = Math.max(0.01, +ev.target.value / 100); }); q("nFace").onchange = ev => editNew(L => { L.face = ev.target.value; }); }
  if (q("dAll")) q("dAll").onclick = () => deleteLights([...sel], "all");
  if (q("dDummy")) q("dDummy").onclick = () => deleteLights([...sel], "dummy");
  if (q("dLens")) q("dLens").onclick = () => deleteLights([...sel], "lens");
  if (q("dRestore")) q("dRestore").onclick = () => restoreLights([...sel]);
  q("fUsed").onchange = ev => { ev.target.checked ? addToState([...sel]) : removeFromState([...sel]); };
  if (!e) return;
  q("fPatInfo").textContent = patInfo(e);
  q("fColRef").onchange = ev => { const v = ev.target.value; editSel(x => { x.color = v || resolveColor(x.color); }); };
  const setCustom = () => { const c = hexRgb(q("fCol").value), a = clamp(+q("fAlpha").value || 0, 0, 255); editSel(x => { x.color = [c[0], c[1], c[2], a]; }); };
  q("fCol").oninput = setCustom; q("fAlpha").onchange = setCustom;
  if (q("fMakeRef")) q("fMakeRef").onclick = () => {
    const name = prompt("Name for this colour:"); if (!name) return;
    const c = resolveColor(e.color); cfg.sirens.references = cfg.sirens.references || {}; cfg.sirens.references.colors = cfg.sirens.references.colors || {};
    cfg.sirens.references.colors[name] = { red: c[0], green: c[1], blue: c[2], alpha: c[3] };
    editSel(x => { x.color = name; });
  };
  const offSet = () => { const on = q("fOffOn").checked, c = hexRgb(q("fOff").value); editSel(x => { if (on) x.color_off = c; else delete x.color_off; }); };
  q("fOff").oninput = () => { q("fOffOn").checked = true; offSet(); }; q("fOffOn").onchange = offSet;
  document.querySelectorAll('input[name=fState]').forEach(r => r.onchange = ev => editSel(x => { x.state = +ev.target.value; }));
  q("fInvert").onclick = () => editSel(x => { x.state = isOnState(x.state) ? 0 : 1; });
  q("fPat").onchange = ev => { try { const p = parsePatternText(ev.target.value); editSel(x => { x.pattern = p; }); } catch (err) { q("fPatInfo").innerHTML = '<span class="bad">' + esc(err.message) + "</span>"; } };
  q("fPat").oninput = ev => { try { const p = parsePatternText(ev.target.value); q("fPatInfo").textContent = patInfo({ pattern: p, state: e.state }); } catch (err) { q("fPatInfo").innerHTML = '<span class="bad">' + esc(err.message) + "</span>"; } };
  document.querySelectorAll("[data-pre]").forEach(b => b.onclick = () => { const p = PRESETS[+b.dataset.pre]; editSel(x => { x.pattern = p[1].slice(); if (p[2] != null) x.state = p[2]; }); });
  const num = (id, key, obj) => { q(id).onchange = ev => editSel(x => { setOrDelete(obj ? obj(x) : x, key, ev.target.value === "" ? undefined : +ev.target.value); }); };
  num("fDelay", "delay"); num("fSize", "size"); num("fRadius", "radius"); num("fInertia", "inertia");
  q("fShadow").onchange = ev => editSel(x => { const v = ev.target.value === "" ? undefined : +ev.target.value; if (v === undefined || v === 0) { if (x.shadow) { delete x.shadow.size; if (!Object.keys(x.shadow).length) delete x.shadow; } } else { x.shadow = x.shadow || {}; x.shadow.size = v; } });
  q("fTex").onchange = ev => editSel(x => setOrDelete(x, "texture", ev.target.value || undefined));
  q("fType").onchange = ev => editSel(x => { setOrDelete(x, "type", ev.target.value || undefined); if (ev.target.value === "rotator" && !x.rotator) x.rotator = { direction: "clockwise", type: "linear", time: 1000, radius: 360, offset: 0 }; });
  if (q("rDir")) {
    const rset = (k, v) => editSel(x => { x.rotator = x.rotator || {}; x.rotator[k] = v; });
    q("rDir").onchange = ev => rset("direction", ev.target.value); q("rType").onchange = ev => rset("type", ev.target.value);
    q("rTime").onchange = ev => rset("time", +ev.target.value); q("rRad").onchange = ev => rset("radius", +ev.target.value); q("rOff").onchange = ev => rset("offset", +ev.target.value);
  }
  q("fExtraApply").onclick = () => {
    let obj; const txt = q("fExtra").value.trim();
    try { obj = txt ? parseJSONC("{" + txt + "}") : {}; } catch (err) { q("fExtraErr").textContent = "Not valid JSON: " + err.message; return; }
    const known = new Set(["color", "color_off", "pattern", "state", "delay", "size", "texture", "type", "radius", "inertia", "rotator"]);
    editSel(x => {
      for (const k of Object.keys(x)) if (!known.has(k) && k !== "shadow") delete x[k];
      const size = x.shadow && x.shadow.size; delete x.shadow;
      for (const k of Object.keys(obj)) x[k] = obj[k];
      if (size != null) { x.shadow = Object.assign({}, x.shadow || {}, { size }); }
    });
  };
}

// ---------------------------------------------------------------- UI: colours tab
function renderColors() {
  const box = $("colList");
  if (!cfg) { box.innerHTML = '<div class="note">Load a vehicle first.</div>'; return; }
  const refs = (cfg.sirens.references && cfg.sirens.references.colors) || {};
  const names = Object.keys(refs);
  if (!names.length) { box.innerHTML = '<div class="note">No named colours yet. Lights can still use their own colour.</div>'; return; }
  box.innerHTML = names.map(n => { const c = resolveColor(refs[n]); return `<div class="colrow" data-n="${esc(n)}"><input type="color" value="${rgbHex(c)}" data-k="c"><input type="text" value="${esc(n)}" data-k="n"><span class="note">α</span><input type="number" min="0" max="255" value="${c[3]}" style="width:58px" data-k="a"><button class="small" data-k="d" title="Delete">✕</button></div>`; }).join("");
  box.querySelectorAll(".colrow").forEach(row => {
    const n = row.dataset.n;
    const write = () => { const c = hexRgb(row.querySelector("[data-k=c]").value), a = clamp(+row.querySelector("[data-k=a]").value || 0, 0, 255); refs[n] = { red: c[0], green: c[1], blue: c[2], alpha: a }; changed(); };
    row.querySelector("[data-k=c]").oninput = write; row.querySelector("[data-k=a]").onchange = write;
    row.querySelector("[data-k=n]").onchange = ev => {
      const nn = ev.target.value.trim(); if (!nn || nn === n || refs[nn]) { ev.target.value = n; return; }
      const copy = {}; for (const k of Object.keys(refs)) copy[k === n ? nn : k] = refs[k]; cfg.sirens.references.colors = copy;
      for (const st of Object.values(statesObj())) for (const [k, v] of Object.entries(st)) if (isSirenKey(k, v) && v.color === n) v.color = nn;
      changed();
    };
    row.querySelector("[data-k=d]").onclick = () => {
      const users = []; for (const [sn, st] of Object.entries(statesObj())) for (const [k, v] of Object.entries(st)) if (isSirenKey(k, v) && v.color === n) users.push(v);
      if (users.length && !confirm(`"${n}" is used by ${users.length} light(s). Delete it and give them its RGB value?`)) return;
      const c = resolveColor(refs[n]); users.forEach(v => v.color = c); delete refs[n]; changed();
    };
  });
}
$("colAdd").onclick = () => {
  if (!cfg) return; const name = prompt("Colour name:", "Blue"); if (!name) return;
  cfg.sirens.references = cfg.sirens.references || {}; cfg.sirens.references.colors = cfg.sirens.references.colors || {};
  if (cfg.sirens.references.colors[name]) return alert("That name is taken.");
  cfg.sirens.references.colors[name] = { red: 0, green: 80, blue: 255, alpha: 70 }; changed();
};

// ---------------------------------------------------------------- UI: file tab
function renderFile() {
  if (!cfg) return;
  const md = cfg.metadata || {};
  $("mImv").checked = !!cfg.sirens.imvehft;
  $("mAuthor").value = md.author ?? ""; $("mDesc").value = md.desc ?? ""; $("mMinver").value = md.minver ?? "";
  $("fileInfo").innerHTML = cfgSource ? (cfgSource.isNew ? "New config, will be saved as <b>" + esc(cfgSource.path) + "</b>" : "Editing <b>" + esc(cfgSource.path) + "</b>") + (dirty ? ' · <span class="warn">unsaved changes</span>' : "") : "—";
  if (document.activeElement !== $("rawJson")) $("rawJson").value = JSON.stringify(exportCfg(), null, 4);
  if (legacyLayout) $("fileInfo").innerHTML += "<br>Older layout (modes directly under <code>sirens</code>, no <code>states</code> block); it is saved in the same layout.";
  if (scene) {
    const noDummy = scene.sirenIds.filter(id => !scene.sirenMap.get(id).dummies.length), noMat = scene.sirenIds.filter(id => !scene.sirenMap.get(id).mats);
    const cfgIds = new Set(); for (const n of stateNames()) for (const id of stateEntries(n).keys()) cfgIds.add(id);
    const missing = [...cfgIds].filter(id => !scene.sirenMap.has(id)).sort((a, b) => a - b);
    $("modelInfo").innerHTML = `<b>${esc(scene.name)}</b> · ${scene.sirenIds.length} siren IDs in the model: ${scene.sirenIds.join(", ") || "none"}` +
      (noDummy.length ? `<br><span class="warn">No dummy (no corona in game): ${noDummy.join(", ")}</span>` : "") +
      (noMat.length ? `<br><span class="warn">Dummy only, no lens material: ${noMat.join(", ")}</span>` : "") +
      (missing.length ? `<br><span class="warn">In the config but not in this model: ${missing.join(", ")}</span>` : "") +
      (Object.keys(moves).length ? `<br>Moved lights: ${Object.keys(moves).join(", ")}` : "") +
      (Object.keys(removed).length ? `<br>Deleted: ${Object.keys(removed).map(k => k + (removed[k] === "dummy" ? " (dummy)" : removed[k] === "lens" ? " (lens)" : "")).join(", ")}` : "") +
      (Object.keys(added).length ? `<br>New lights: ${Object.keys(added).join(", ")}` : "") +
      (Object.keys(turns).length ? `<br>Turned dummies: ${Object.keys(turns).map(k => k + " (" + turns[k] + "°)").join(", ")}` : "") +
      (Object.keys(moves).length || Object.keys(removed).length || Object.keys(added).length || Object.keys(turns).length ? ` · Save writes this into <b>${esc(lastLoad.dffSource.path)}</b>` + (lastLoad.dffSource.dir ? " (the original is kept as .dff.bak)" : " (downloaded, since it can't be written in place)") : "");
  }
}
const mdSet = (k, num) => ev => { cfg.metadata = cfg.metadata || {}; setOrDelete(cfg.metadata, k, num ? (ev.target.value === "" ? undefined : +ev.target.value) : ev.target.value); changed(); };
$("mImv").onchange = ev => { if (ev.target.checked) cfg.sirens.imvehft = true; else delete cfg.sirens.imvehft; rebuildScene(); changed(); };
function rebuildScene() { if (!lastLoad) return; disposeScene(scene); for (const el of labelEls.values()) el.remove(); labelEls.clear(); scene = buildScene(lastLoad.parsed, lastLoad.txds, lastLoad.name); applyMoves(); }
$("mAuthor").onchange = mdSet("author"); $("mDesc").onchange = mdSet("desc"); $("mMinver").onchange = mdSet("minver", true);
$("rawApply").onclick = () => { try { const p = !!cfg.sirens.imvehft, n = normalizeCfg(parseJSONC($("rawJson").value)); cfg = n.cfg; legacyLayout = n.legacy; imvChanged(p); $("rawErr").textContent = ""; if (!statesObj()[curState]) curState = stateNames()[0] || null; changed(); } catch (err) { $("rawErr").textContent = err.message; } };
$("rawReload").onclick = () => { $("rawJson").value = JSON.stringify(exportCfg(), null, 4); $("rawErr").textContent = ""; };

document.querySelectorAll(".tabs button").forEach(b => b.onclick = () => {
  document.querySelectorAll(".tabs button").forEach(x => x.classList.toggle("on", x === b));
  document.querySelectorAll(".tabpage").forEach(p => p.classList.toggle("on", p.id === b.dataset.tab));
});

// ---------------------------------------------------------------- refresh
function refreshUI() {
  const has = !!cfg;
  $("bSave").disabled = !has; $("bDownload").disabled = !has;
  $("bUndo").disabled = !undoStack.length; $("bRedo").disabled = !redoStack.length;
  $("bSave").textContent = dirty ? "Save*" : "Save";
  if (!has) return;
  if (curState && !statesObj()[curState]) curState = null;
  if (!curState) curState = stateNames()[0] || null;
  const names = stateNames();
  const opts = names.map((n, i) => `<option value="${esc(n)}" ${n === curState ? "selected" : ""}>${i < 9 ? "[" + (i + 1) + "] " : ""}${esc(n)}</option>`).join("");
  $("stateList").innerHTML = opts || "<option disabled>(no states)</option>";
  $("stateQuick").innerHTML = opts;
  const st = curState ? statesObj()[curState] : null;
  $("stSound").value = st && st.sound ? st.sound : ""; $("stPaint").value = st && st.paintjob != null ? st.paintjob : "";
  $("tlTitle").textContent = curState ? "Timeline — " + curState : "Timeline";
  $("tlNote").textContent = curState ? stateEntries(curState).size + " lights · click a row to select · grey rows: click to add" : "";
  if (!document.activeElement || !$("selBox").contains(document.activeElement)) renderSel();
  else { const f = document.activeElement; renderSel(); if (f.id && $(f.id)) { $(f.id).focus(); } }
  renderColors(); renderFile();
  document.title = (dirty ? "• " : "") + (curModel ? curModel.name + " — " : "") + "ModelExtras Siren Editor";
}
