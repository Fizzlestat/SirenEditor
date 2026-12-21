"use strict";
// Small helpers and a JSONC (JSON with comments) parser.

/* ======================================================================================
   ModelExtras Siren Editor.
   Pattern timing follows ModelExtras' sirens.cpp: every pattern entry is a duration that
   toggles the light; at the end of the list the light resets to its "state" and the list
   restarts; "delay" keeps the light off after switch-on; [[n,a,b],c] repeats a,b n times.
   ====================================================================================== */

// ---------------------------------------------------------------- small helpers
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const hex2 = v => v.toString(16).padStart(2, "0");
const rgbHex = c => "#" + hex2(c[0] | 0) + hex2(c[1] | 0) + hex2(c[2] | 0);
const hexRgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function setStatus(msg, cls) { const s = $("status"); s.textContent = msg; s.className = cls || ""; s.title = msg; }

// ---------------------------------------------------------------- JSONC
function parseJSONC(text) {
  let out = "", i = 0, inStr = false;
  while (i < text.length) {
    const c = text[i], n = text[i + 1];
    if (inStr) { out += c; if (c === "\\") { out += n; i += 2; continue; } if (c === '"') inStr = false; i++; continue; }
    if (c === '"') { inStr = true; out += c; i++; continue; }
    if (c === "/" && n === "/") { while (i < text.length && text[i] !== "\n") i++; continue; }
    if (c === "/" && n === "*") { i += 2; while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) i++; i += 2; continue; }
    out += c; i++;
  }
  out = out.replace(/,(\s*[}\]])/g, "$1").replace(/^﻿/, "");
  return JSON.parse(out);
}
