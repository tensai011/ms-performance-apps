'use strict';
/**
 * msp_ui.js - the MS Performance look, written by MS Performance: dark cards with one corner cut off and a gold
 * stripe, slanted buttons, bold capitals. Each app keeps a copy (an app is built from its own folder); tests/run.js
 * checks the copies match.
 */
const C = { GOLD: '#f5b814', CREAM: '#f4f0e6', TEXT: '#cfcbc2', DIM: '#9ea2a9', RED: '#e5172f', ORANGE: '#ff7a1a',
    GREEN: '#3ddc84', PANEL: '#15171b', BTN: '#1e2126', OFF: '#17191c', OFFTEXT: '#4a4e55', TILE: '#1c1f24' };
const CUT = 22;         // the cut corner of a card
const LEAN = 0.25;      // a button leans right by this share of its height

/** A card: the top right and bottom left corners cut, a gold stripe on its top edge. */
function panel(cv, x, y, w, h) {
    const r = x + w, b = y + h;
    cv.fill([[x, y], [r - CUT, y], [r, y + CUT], [r, b], [x + CUT, b], [x, b - CUT]], C.PANEL);
    cv.fillRect(x, y, 96, 3, C.GOLD);
}
/** A slanted button. run null: greyed out, no touch. opts: sel (gold, chosen), fill, color, size. */
function button(cv, x, y, w, h, text, run, key, opts) {
    const o = opts || {}, lean = h * LEAN;
    let bg = C.OFF, fg = C.OFFTEXT;
    if (o.sel) { bg = C.GOLD; fg = '#111111'; } else if (run) { bg = o.fill || C.BTN; fg = o.color || C.CREAM; }
    cv.quad([[x, y + h], [x + lean, y], [x + lean + w, y], [x + w, y + h]], bg);
    cv.text(text, x + (w + lean) / 2, y + h / 2 + 7, o.size || 20, fg, { align: 'center', font: 'bold', spacing: 0.15, literal: true });
    if (run && typeof cv.target === 'function') cv.target(x, y, w + lean, h, run, key, 6, lean);
}
/** A card's title, and an orange line under it. */
function title(cv, x, y, text, sub) {
    cv.text(text, x + 26, y + 44, 28, C.CREAM, { font: 'bold', spacing: 0.1, literal: true });
    if (sub) cv.text(sub, x + 26, y + 76, 16, C.ORANGE, { font: 'bold', spacing: 0.3, literal: true });
}
/** A small grey label in capitals. */
function label(cv, x, y, text) { cv.text(String(text).toUpperCase(), x, y, 14, C.DIM, { font: 'bold', spacing: 0.25, literal: true }); }
/** A big number and its unit after it; the number's width back. */
function big(cv, x, y, value, unit, size, color) {
    const w = cv.text(String(value), x, y, size, color || C.CREAM, { font: 'bold', literal: true });
    if (unit) cv.text(unit, x + w + 8, y, Math.round(size * 0.36), C.DIM, { font: 'bold', literal: true });
    return w;
}
/** A coloured dot and a line of text. */
function status(cv, x, y, text, color) {
    cv.circle(x + 8, y - 6, 7, color);
    cv.text(String(text), x + 24, y, 16, color === C.DIM ? C.DIM : C.CREAM, { font: 'bold', literal: true });
}
const BADGE = { text: 'MS Performance', color: C.CREAM };
/** 12345 -> '12,345' */
const thousands = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

module.exports = { C, panel, button, title, label, big, status, BADGE, thousands };
