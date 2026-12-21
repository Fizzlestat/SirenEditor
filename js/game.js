"use strict";
// GTA folder access, saving, and the open buttons.

// ---------------------------------------------------------------- game folder access
const DB = { open() { return new Promise((res, rej) => { const r = indexedDB.open("siren-editor", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); },
  async get(k) { const d = await this.open(); return new Promise(res => { const r = d.transaction("kv").objectStore("kv").get(k); r.onsuccess = () => res(r.result); r.onerror = () => res(null); }); },
  async set(k, v) { const d = await this.open(); return new Promise(res => { const t = d.transaction("kv", "readwrite"); t.objectStore("kv").put(v, k); t.oncomplete = () => res(); t.onerror = () => res(); }); } };

async function subDir(dir, path) { let d = dir; for (const part of path.split("/").filter(Boolean)) { let found = null; for await (const [n, h] of d.entries()) if (h.kind === "directory" && n.toLowerCase() === part.toLowerCase()) { found = h; break; } if (!found) return null; d = found; } return d; }
async function fileIn(dir, name) { if (!dir) return null; for await (const [n, h] of dir.entries()) if (h.kind === "file" && n.toLowerCase() === name.toLowerCase()) return h; return null; }
async function fileAt(root, path) { const parts = path.split("/"); const d = await subDir(root, parts.slice(0, -1).join("/")); return fileIn(d, parts[parts.length - 1]); }

async function scanGame(root) {
  setStatus("Scanning " + root.name + "…");
  const g = { root, ide: new Map(), byId: new Map(), modloaderTxd: new Map(), cfgNames: new Set(), img: null, imgFile: null, meData: await subDir(root, "ModelExtras/data") };
  const ideH = await fileAt(root, "data/vehicles.ide");
  if (ideH) {
    let inCars = false;
    for (const raw of (await (await ideH.getFile()).text()).split(/\r?\n/)) {
      const line = raw.replace(/#.*/, "").trim(); if (!line) continue;
      if (/^cars$/i.test(line)) { inCars = true; continue; } if (/^end$/i.test(line)) { inCars = false; continue; }
      if (!inCars) continue;
      const f = line.split(",").map(s => s.trim()); if (f.length < 4) continue;
      const v = { id: +f[0], name: f[1].toLowerCase(), txd: f[2].toLowerCase(), type: f[3].toLowerCase(), game: f[4] || "" };
      g.ide.set(v.name, v); g.byId.set(v.id, v);
    }
  }
  const list = [];
  const ml = await subDir(root, "modloader");
  const walk = async (dir, path, depth) => {
    if (depth > 6) return;
    for await (const [n, h] of dir.entries()) {
      if (h.kind === "directory") { if (!n.startsWith(".")) await walk(h, path + "/" + n, depth + 1); continue; }
      const low = n.toLowerCase();
      if (low.endsWith(".dff")) { const nm = low.slice(0, -4); list.push({ name: nm, kind: "file", handle: h, dir, path: path + "/" + n, ide: g.ide.get(nm) }); }
      else if (low.endsWith(".txd") && !g.modloaderTxd.has(low.slice(0, -4))) g.modloaderTxd.set(low.slice(0, -4), { handle: h, dir });
      else if (low.endsWith(".jsonc")) g.cfgNames.add(path + "/" + low);
    }
  };
  if (ml) await walk(ml, "modloader", 0);
  const imgH = await fileAt(root, "models/gta3.img");
  if (imgH) {
    g.imgFile = await imgH.getFile(); g.img = await readImgDir(g.imgFile);
    if (g.img) for (const [nm, v] of g.ide) if (g.img.has(nm + ".dff")) list.push({ name: nm, kind: "img", path: "models/gta3.img/" + nm + ".dff", ide: v, overridden: list.some(m => m.kind === "file" && m.name === nm) });
  }
  if (g.meData) for await (const [n, h] of g.meData.entries()) if (h.kind === "file" && n.toLowerCase().endsWith(".jsonc")) g.cfgNames.add("me/" + n.toLowerCase());
  for (const m of list) {
    const cand = m.ide ? [m.ide.id + ".jsonc", m.name + ".jsonc"] : [m.name + ".jsonc"];
    m.hasCfg = cand.some(n => g.cfgNames.has("me/" + n) || (m.kind === "file" && g.cfgNames.has(folderOf(m) + "/" + n)));
  }
  const gen = await fileAt(root, "models/generic/vehicle.txd");
  g.genericTxd = gen ? parseTXD(await (await gen.getFile()).arrayBuffer()) : null;
  // which modloader DFFs are vehicles: listed in vehicles.ide, or the model itself has vehicle dummies
  for (const m of list) {
    if (m.kind !== "file") { m.vehicle = true; continue; }
    if (m.ide) { m.vehicle = true; continue; }
    try { const head = new Uint8Array(await (await m.handle.getFile()).slice(0, 400000).arrayBuffer()); let s = ""; for (let i = 0; i < head.length; i += 8192) s += String.fromCharCode.apply(null, head.subarray(i, i + 8192)); m.vehicle = /chassis_dummy|wheel_[lr][fbm]_dummy/i.test(s); }
    catch (e) { m.vehicle = false; }
  }
  list.sort((a, b) => (a.kind === "file" ? 0 : 1) - (b.kind === "file" ? 0 : 1) || folderOf(a).localeCompare(folderOf(b)) || a.name.localeCompare(b.name));
  game = g; models = list;
  $("srcFilter").disabled = false; $("modelSel").disabled = false;
  fillModelList();
  const mlv = list.filter(m => m.kind === "file" && m.vehicle).length, other = list.filter(m => m.kind === "file" && !m.vehicle).length;
  setStatus(`Found ${mlv} vehicles in modloader, ${list.filter(m => m.kind === "file" && m.vehicle && m.hasCfg).length} with a ModelExtras config` + (other ? ` (${other} other models hidden)` : "") + ". Pick one in “Vehicle”.");
}
function folderOf(m) { return m.kind === "file" ? m.path.replace(/\/[^/]+$/, "") : "gta3.img"; }
function fillModelList() {
  const f = $("srcFilter").value, sel = $("modelSel");
  const shown = models.filter(m => f === "every" ? m.kind === "file" : f === "ml" ? m.kind === "file" && m.vehicle : m.vehicle);
  const groups = new Map();
  for (const m of shown) { const k = m.kind === "file" ? folderOf(m) + (m.vehicle ? "" : " (not vehicles)") : "gta3.img (stock)"; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(m); }
  sel.innerHTML = `<option value="">— pick a vehicle (${shown.length}) —</option>` + [...groups].map(([k, ms]) => `<optgroup label="${esc(k)}">` + ms.map(m => `<option value="${models.indexOf(m)}" ${m === curModel ? "selected" : ""}>${esc(modelText(m))}</option>`).join("") + "</optgroup>").join("");
}
function modelText(m) { return m.name + (m.ide ? "  (" + m.ide.id + (m.ide.type && m.ide.type !== "car" ? ", " + m.ide.type : "") + ")" : "") + (m.overridden ? "  [replaced by modloader]" : "") + (m.hasCfg ? "  ✓ lights" : ""); }


async function readModelBuffers(m) {
  let dff, txd = null;
  if (m.kind === "file") {
    dff = await (await m.handle.getFile()).arrayBuffer();
    const txdName = m.ide ? m.ide.txd : m.name;
    const local = (await fileIn(m.dir, txdName + ".txd")) || (await fileIn(m.dir, m.name + ".txd"));
    const t = local ? { handle: local } : game.modloaderTxd.get(txdName);
    if (t) txd = await (await t.handle.getFile()).arrayBuffer();
    else if (game.img && game.img.has(txdName + ".txd")) { const e = game.img.get(txdName + ".txd"); txd = await game.imgFile.slice(e.off, e.off + e.size).arrayBuffer(); }
  } else {
    const e = game.img.get(m.name + ".dff"); dff = await game.imgFile.slice(e.off, e.off + e.size).arrayBuffer();
    const tn = (m.ide ? m.ide.txd : m.name) + ".txd";
    const ml = game.modloaderTxd.get(tn.slice(0, -4));
    if (ml) txd = await (await ml.handle.getFile()).arrayBuffer();
    else if (game.img.has(tn)) { const t = game.img.get(tn); txd = await game.imgFile.slice(t.off, t.off + t.size).arrayBuffer(); }
  }
  return { dff, txd };
}
async function findConfig(m) {
  const names = m.ide ? [m.ide.id + ".jsonc", m.name + ".jsonc"] : [m.name + ".jsonc"];        // by vehicle ID first
  const places = [];
  if (m.kind === "file") places.push({ dir: m.dir, path: m.path.replace(/\/[^/]+$/, "") });
  if (game.meData) places.push({ dir: game.meData, path: "ModelExtras/data" });
  for (const pl of places) for (const n of names) { const h = await fileIn(pl.dir, n); if (h) return { dir: pl.dir, handle: h, name: h.name, path: pl.path + "/" + h.name, text: await (await h.getFile()).text() }; }
  return null;
}

async function chooseModel(m) {
  if (!m) return;
  if (dirty && !confirm("You have unsaved changes. Discard them and load another vehicle?")) { fillModelList(); return; }
  setStatus("Loading " + m.name + "…");
  try {
    const { dff, txd } = await readModelBuffers(m);
    const found = await findConfig(m);
    let conf;
    if (found) conf = parseJSONC(found.text);
    else conf = null;
    const src = found ? { dir: found.dir, name: found.name, path: found.path, isNew: false } : (game.meData ? { dir: game.meData, name: m.name + ".jsonc", path: "ModelExtras/data/" + m.name + ".jsonc", isNew: true } : null);
    loadVehicle({ name: m.name, dff, txds: [txd ? parseTXD(txd) : null, game.genericTxd], config: conf, configText: found ? found.text : null, source: src,
      dffSource: m.kind === "file" ? { dir: m.dir, name: m.handle.name, path: m.path } : { name: m.name + ".dff", path: m.path, img: true } });
    curModel = m; fillModelList(); $("modelSel").blur();
    setStatus(found ? "Loaded " + m.name + " with " + found.path : "Loaded " + m.name + " — no ModelExtras config yet; a new one will be created on save.", found ? "" : "warn");
  } catch (err) { console.error(err); setStatus("Could not load " + m.name + ": " + err.message, "bad"); }
}

function newConfig(name) {
  return { metadata: { author: "", desc: name + " sirens", minver: 30100 },
    sirens: { references: { colors: { Red: { red: 255, green: 20, blue: 10, alpha: 70 }, Blue: { red: 10, green: 80, blue: 255, alpha: 70 }, White: { red: 255, green: 255, blue: 255, alpha: 90 }, Amber: { red: 255, green: 170, blue: 0, alpha: 60 } } },
      states: { "1. emergency": {} } } };
}

// public entry point (also used by "Open files…")
function loadVehicle({ name, dff, txds, config, configText, source, dffSource }) {
  const parsed = parseDFF(dff);
  moves = {}; removed = {}; added = {}; turns = {}; savedMoves = movesKey();
  const norm = normalizeCfg(config || newConfig(name)); cfg = norm.cfg; legacyLayout = norm.legacy;
  if (!cfg.sirens) cfg.sirens = {};

  statesObj();
  if (!config && parsed) {                                         // seed a new config with every siren ID in the model
    const idsOf = imv => { const s = new Set(); parsed.geoms.forEach(g => g.mats.forEach(mt => { const k = matKind(mt.color, imv); if (k.siren != null) s.add(k.siren); })); return s; };
    let ids = idsOf(false);
    // ImVehFt-style model (light_em dummies, materials R 240-255 G 0 B 0): ModelExtras only reads it with "imvehft": true
    if (!ids.size && (idsOf(true).size || parsed.frames.some(fr => /^light_em\d+/i.test(fr.name)))) { cfg.sirens.imvehft = true; ids = idsOf(true); }
    const st = cfg.sirens.states["1. emergency"]; [...ids].sort((a, b) => a - b).forEach((id, i) => st[String(id)] = { color: i % 2 ? "Blue" : "Red", pattern: [250, 250], state: i % 2 ? 0 : 1 });
  }
  disposeScene(scene);
  scene = buildScene(parsed, txds || [], name); lastLoad = { parsed, txds: txds || [], name, dffSource: dffSource || { name: name + ".dff", path: name + ".dff" } };
  originalText = configText || null; cfgSource = source || null;
  curState = stateNames()[0] || null; sel.clear(); simT = 0; sirenOn = true; $("bSiren").textContent = "Lights ON";
  for (const el of labelEls.values()) el.remove(); labelEls.clear();
  rearView();
  resetHistory(); savedCfg = config ? JSON.stringify(cfg) : ""; if (!config) dirty = true;
  $("empty").classList.add("hide"); $("viewbar").classList.remove("hide"); $("hint").classList.remove("hide");
  refreshUI();
}

// ---------------------------------------------------------------- save
function serialized() { return JSON.stringify(exportCfg(), null, 4) + "\n"; }
async function writable(dir) { if (await dir.queryPermission({ mode: "readwrite" }) !== "granted" && await dir.requestPermission({ mode: "readwrite" }) !== "granted") throw new Error("write permission was not granted"); }
async function writeFile(dir, name, data) { const fh = await dir.getFileHandle(name, { create: true }), w = await fh.createWritable(); await w.write(data); await w.close(); }
function downloadBlob(name, data, type) { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
async function save() {
  if (!cfg) return;
  const dffChanged = movesKey() !== savedMoves, cfgChanged = !dffChanged || JSON.stringify(cfg) !== savedCfg || (cfgSource && cfgSource.isNew);
  const done = [], downloaded = [];
  try {
    if (dffChanged) {                                  // light positions go into the model itself
      const ds = lastLoad.dffSource;
      if (ds.dir) {
        await writable(ds.dir);
        if (!(await fileIn(ds.dir, ds.name + ".bak"))) await writeFile(ds.dir, ds.name + ".bak", lastLoad.parsed.buf);
        const rep = {}; await writeFile(ds.dir, ds.name, patchedDFF(rep)); done.push(ds.path + (rep.renamed && rep.renamed.length ? " (" + rep.renamed.join(", ") + " had parts under it, so it was renamed with an x instead of removed)" : ""));
      } else { downloadBlob(ds.name, patchedDFF(), "application/octet-stream"); downloaded.push(ds.name); }
      savedMoves = movesKey();
    }
    if (cfgChanged) {
      if (!cfgSource || !cfgSource.dir) { downloadBlob(cfgSource ? cfgSource.name : scene.name + ".jsonc", serialized(), "application/json"); downloaded.push(cfgSource ? cfgSource.name : scene.name + ".jsonc"); }
      else {
        await writable(cfgSource.dir);
        if (originalText != null && !(await fileIn(cfgSource.dir, cfgSource.name + ".bak"))) await writeFile(cfgSource.dir, cfgSource.name + ".bak", originalText);
        await writeFile(cfgSource.dir, cfgSource.name, serialized()); done.push(cfgSource.path);
        if (originalText == null) originalText = serialized();
        cfgSource.isNew = false;
      }
      savedCfg = JSON.stringify(cfg);
    }
    dirty = false;
    setStatus((done.length ? "Saved " + done.join(" + ") : "") + (downloaded.length ? (done.length ? " · " : "") + "Downloaded " + downloaded.join(" + ") + (lastLoad.dffSource.img && dffChanged ? " (models in gta3.img can't be changed in place: put the .dff in a modloader folder)" : "") : "") + " · " + new Date().toLocaleTimeString(), "ok");
    refreshUI();
  } catch (err) { console.error(err); setStatus("Save failed: " + err.message + " — use Download instead.", "bad"); }
}
function download() {
  if (!cfg) return;
  const name = cfgSource ? cfgSource.name : (scene ? scene.name : "vehicle") + ".jsonc";
  downloadBlob(name, serialized(), "application/json");
  const files = [name];
  if (Object.keys(moves).length || Object.keys(removed).length || Object.keys(added).length || Object.keys(turns).length) { downloadBlob(lastLoad.dffSource.name, patchedDFF(), "application/octet-stream"); files.push(lastLoad.dffSource.name); }
  if (!cfgSource || !cfgSource.dir) { dirty = false; savedMoves = movesKey(); savedCfg = JSON.stringify(cfg); refreshUI(); }
  setStatus("Downloaded " + files.join(" + ") + ". The .jsonc goes in ModelExtras\\data\\" + (files.length > 1 ? ", the .dff replaces the car's model" : "") + ".", "ok");
}
$("bSave").onclick = save; $("bDownload").onclick = download;
$("bUndo").onclick = undo; $("bRedo").onclick = redo;
window.addEventListener("beforeunload", e => { if (dirty) { e.preventDefault(); e.returnValue = ""; } });

// ---------------------------------------------------------------- open buttons
$("bOpen").onclick = async () => {
  if (!window.showDirectoryPicker) { alert("This browser can't open folders. Use Microsoft Edge or Chrome, or use “Open files…”."); return; }
  try { const root = await window.showDirectoryPicker({ id: "gtasa", mode: "readwrite" }); await DB.set("root", root); await scanGame(root); }
  catch (err) { if (err.name !== "AbortError") setStatus("Could not open the folder: " + err.message, "bad"); }
};
$("bReopen").onclick = async () => {
  const root = await DB.get("root"); if (!root) return;
  try { if (await root.requestPermission({ mode: "readwrite" }) !== "granted") return; $("bReopen").classList.add("hide"); await scanGame(root); }
  catch (err) { setStatus("Could not reopen: " + err.message, "bad"); }
};
(async () => { try { const root = await DB.get("root"); if (root) { $("bReopen").textContent = "Reopen “" + root.name + "”"; $("bReopen").classList.remove("hide"); } } catch (e) { } })();
$("bFiles").onclick = () => $("fileIn").click();
$("fileIn").onchange = async ev => {
  const files = [...ev.target.files]; ev.target.value = "";
  const dffF = files.find(f => /\.dff$/i.test(f.name)); if (!dffF) { alert("Pick at least a .dff file (you can add its .txd and .jsonc in the same selection)."); return; }
  if (dirty && !confirm("Discard unsaved changes?")) return;
  const name = dffF.name.replace(/\.dff$/i, "").toLowerCase();
  const txds = await Promise.all(files.filter(f => /\.txd$/i.test(f.name)).map(async f => parseTXD(await f.arrayBuffer())));
  const jf = files.find(f => /\.jsonc?$/i.test(f.name)), text = jf ? await jf.text() : null;
  try {
    loadVehicle({ name, dff: await dffF.arrayBuffer(), txds, config: text ? parseJSONC(text) : null, configText: text, source: { dir: null, name: jf ? jf.name : name + ".jsonc", path: jf ? jf.name : name + ".jsonc", isNew: !jf }, dffSource: { name: dffF.name, path: dffF.name } });
    curModel = { name }; setStatus("Loaded " + dffF.name + (jf ? " + " + jf.name : "") + ". Save downloads the .jsonc.");
  } catch (err) { console.error(err); setStatus("Could not load: " + err.message, "bad"); }
};
$("modelSel").addEventListener("change", e => { if (e.target.value !== "") chooseModel(models[+e.target.value]); });
$("srcFilter").addEventListener("change", fillModelList);
