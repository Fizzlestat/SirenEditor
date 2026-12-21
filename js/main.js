"use strict";
// View bar wiring, the test API and the render loop start.

// ---------------------------------------------------------------- view bar
$("bPlay").onclick = togglePlay; $("bRestart").onclick = restart; $("bSiren").onclick = toggleSiren;
$("speed").onchange = e => speed = +e.target.value;
$("bNight").onclick = () => { night = !night; $("bNight").textContent = night ? "Night" : "Day"; };
$("glow").oninput = e => glow = +e.target.value;
$("bView").onclick = rearView;
function moveModeChanged() { $("view").classList.toggle("moving", $("cMove").checked); setStatus($("cMove").checked ? "Move lights: drag a light (or its ID) in the view. Hold X, Y or Z to lock an axis, Esc cancels. Saving writes the new positions into the .dff (a .bak copy is kept)." : "Move lights off."); }
$("cMove").onchange = moveModeChanged;
$("bNewLight").onclick = newLight;
$("tlAll").onchange = () => refreshUI();

window.SirenEditor = { loadVehicle, parseDFF, parseTXD, parseJSONC, patternOn, get cfg() { return cfg; }, get scene() { return scene; }, setTime(t) { simT = t; }, get moves() { return moves; }, get removed() { return removed; }, get added() { return added; }, get turns() { return turns; }, newLight, turnLights, facingAngle, deleteLights, restoreLights, anchorOf, patchedDFF, moveBy, moveTargets, undo, redo, save, get sel() { return sel; }, set sel(v) { sel = v; refreshUI(); }, changed };
requestAnimationFrame(loop);
