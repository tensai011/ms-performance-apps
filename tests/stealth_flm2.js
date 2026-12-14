'use strict';
// node tests/stealth_flm2.js - FLM02 Stealth against a fake headlight unit (no car):
// a 20 s hold refused -> 2 s holds, only lit channels dark, renewed, ended by the parked gate, channels handed back.
const assert = require('assert');
const { Lamps } = require('../apps/sheyar_lightshow/lamps');
const sent = [];
const lit = [0, 4];                                   // channels 1 and 5 lit, the rest dark
const diag = { physical: async (t, sid, d) => {
    sent.push([t, sid].concat(d));
    if (sid === 0x10) return [0x50, d[0]];
    if (sid === 0x3E) return [0x7E, 0];
    if (sid === 0x22) { const r = [0x62, 0xD6, 0xDB]; for (let i = 0; i < 15; i++) r.push(lit.indexOf(i) >= 0 ? 80 : 0, 0x03, 0xE8, 12, 0); return r; }
    if (sid === 0x31 && d[1] === 0xA5 && d[2] === 0x4B) return d[5] > 2 ? [0x7F, 0x31, 0x31] : [0x71, 0x01, 0xA5, 0x4B];
    return null;
} };
let parked = true;
const l = new Lamps({ diag, log: { info() {}, warn() {} }, allowed: () => (parked ? null : 'only while parked') });
l.headKind = 'flm2'; l.headSides = [0x43, 0x44];
setTimeout(() => { parked = false; }, 2500);
l.stealth({}).then(() => {
    const ch = sent.filter((s) => s[1] === 0x31 && s[3] === 0xA5);
    assert(ch.some((s) => s[7] === 20), 'tried a 20 s hold first');
    const dark = ch.filter((s) => s[6] === 0 && s[7] === 2);
    assert(dark.length >= 8, 'dark writes renewed: ' + dark.length);
    assert(ch.every((s) => s[5] === 1 || s[5] === 5), 'only the lit channels written');
    const back = ch.slice(-4);
    assert(back.every((s) => s[6] === 80 && s[7] === 1), 'handed back at their own PWM');
    assert.deepStrictEqual(sent[sent.length - 1].slice(1), [0x10, 0x01], 'session left');
    assert(/only while parked/.test(l.note), l.note);
    console.log('ok: ' + dark.length + ' dark writes, ended: ' + l.note);
});
