'use strict';
/**
 * msp_ui.js - the MS Performance look (as Light Show): dark panels with a cut corner and a gold bar, slanted
 * buttons, bold capitals. Copied into each app at build time (mgu-repo.json "shared"), so every app looks the same.
 */
const C = { GOLD: '#f5b814', CREAM: '#f4f0e6', TEXT: '#cfcbc2', DIM: '#9ea2a9', RED: '#e5172f', ORANGE: '#ff7a1a',
    GREEN: '#3ddc84', PANEL: '#15171b', BTN: '#1e2126', OFF: '#17191c', OFFTEXT: '#4a4e55', TILE: '#1c1f24' };

function panel(cv, x, y, w, h) {
    const k = 22;
    cv.fill([[x, y], [x + w - k, y], [x + w, y + k], [x + w, y + h], [x + k, y + h], [x, y + h - k]], C.PANEL);
    cv.fillRect(x, y, 96, 3, C.GOLD);
}
/** A slanted button; run null draws it greyed out. sel: gold (the chosen one). */
function button(cv, x, y, w, h, text, run, key, opts) {
    const o = opts || {}, s = h * 0.25;
    const fill = o.sel ? C.GOLD : run ? (o.fill || C.BTN) : C.OFF;
    const tc = o.sel ? '#111111' : run ? (o.color || C.CREAM) : C.OFFTEXT;
    cv.quad([[x + s, y], [x + w + s, y], [x + w, y + h], [x, y + h]], fill);
    cv.text(text, x + w / 2 + s / 2, y + h / 2 + 7, o.size || 20, tc, { align: 'center', font: 'bold', spacing: 0.15, literal: true });
    if (run && typeof cv.target === 'function') cv.target(x, y, w + s, h, run, key, 6, s);
}
/** Title and the orange line under it, at a panel's top left. */
function title(cv, x, y, text, sub) {
    cv.text(text, x + 26, y + 44, 28, C.CREAM, { font: 'bold', spacing: 0.1, literal: true });
    if (sub) cv.text(sub, x + 26, y + 76, 16, C.ORANGE, { font: 'bold', spacing: 0.3, literal: true });
}
/** A small grey label (capitals). */
function label(cv, x, y, text) { cv.text(String(text).toUpperCase(), x, y, 14, C.DIM, { font: 'bold', spacing: 0.25, literal: true }); }
/** A big value with its unit after it; returns the width. */
function big(cv, x, y, value, unit, size, color) {
    const w = cv.text(String(value), x, y, size, color || C.CREAM, { font: 'bold', literal: true });
    if (unit) cv.text(unit, x + w + 8, y, Math.round(size * 0.36), C.DIM, { font: 'bold', literal: true });
    return w;
}
/** A status line: a dot and the text. */
function status(cv, x, y, text, color) {
    cv.circle(x + 8, y - 6, 7, color);
    cv.text(String(text), x + 24, y, 16, color === C.DIM ? C.DIM : C.CREAM, { font: 'bold', literal: true });
}
const BADGE = { text: 'MS Performance', color: C.CREAM };
/** 12345 -> '12,345' */
const thousands = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

module.exports = { C, panel, button, title, label, big, status, BADGE, thousands };
