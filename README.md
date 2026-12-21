# ModelExtras Siren Editor

A web app for editing [ModelExtras](https://github.com/user-grinch/ModelExtras) light patterns for emergency vehicles. Work with any modded vehicle and light setup. No extra dependencies needed.

## Use

Open `index.html` in **Microsoft Edge or Google Chrome** (or another Chromium browser).

- **Open GTA folder…** lists every vehicle in `modloader` and `gta3.img` and finds its ModelExtras config (`ModelExtras\data\<id>.jsonc`).
- **Open files…** loads a `.dff`, `.txd` and `.jsonc` by hand. Use **Download** to save the config.

Firefox and Safari are incompatible with this.

## Features

- States (modes) with timeline editing of each light's pattern
- Move, add and delete lights, as well as change their facing direction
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

