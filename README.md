# ModelExtras Siren Editor

A web app for editing [ModelExtras](https://github.com/user-grinch/ModelExtras) siren light patterns for GTA San Andreas vehicles, with a live 3D preview of the car and its lights. Plain HTML, CSS and JavaScript, with no dependencies or build step.

## Use

Open `index.html` in **Microsoft Edge or Google Chrome** (or another Chromium browser). It runs straight from the file; no install or server needed.

- **Open GTA folder…** lists every vehicle in `modloader` and `gta3.img`, finds its ModelExtras config (`ModelExtras\data\<id>.jsonc`) and saves straight back to it.
- **Open files…** loads a `.dff`, `.txd` and `.jsonc` by hand. Use **Download** to save the config.

Firefox and Safari can't open or write folders, so they only work through **Open files…** and **Download**.

## Features

- States (modes) with timeline editing of each light's pattern
- Move, add and delete lights; facing arrows and Turn 180°
- Shared colour references and per-light colours
- Night view, glow, game-style light cones, and paint colour preview
- Undo/redo

## Code layout

The scripts are plain (non-module) scripts so the page also works from `file://`. They share one global scope and load in this order from `index.html`:

| File | What it does |
| --- | --- |
| `css/editor.css` | All styles |
| `js/util.js` | Small helpers, JSONC parser |
| `js/formats.js` | GTA file formats: DFF (RenderWare stream), TXD, IMG v2 |
| `js/math.js` | 4x4 matrices |
| `js/pattern.js` | Siren pattern engine, mirroring ModelExtras' `sirens.cpp` |
| `js/state.js` | App state, undo/redo, unsaved changes |
| `js/render.js` | WebGL2 renderer and camera |
| `js/lights.js` | Moving, adding, turning and mirroring lights; writing them into the DFF |
| `js/scene.js` | Building the 3D scene from a DFF/TXD and drawing it |
| `js/view.js` | ID labels, mouse and keyboard, playback |
| `js/ui.js` | Timeline, editing operations, side panel tabs |
| `js/game.js` | GTA folder access, saving, open buttons |
| `js/main.js` | View bar wiring, test API, render loop start |
