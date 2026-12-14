'use strict';
/**
 * lights.js - plays a show on the car's outside lights. Written by MS Performance.
 *
 * The body controller (0x40) switches each of its light functions on for a time it is given and then off again by
 * itself: UDS 2E D542 <function, 2 bytes> <time in 10 ms, 2 bytes>, in the extended session (10 03). So every flash
 * here is the car's own light, switched off by the car: if the app stops mid-show nothing stays lit.
 * The head unit's diagnostic link takes one request at a time (about 200 ms each): a step of n lights takes n
 * requests, and the first of them is given the longest time, so all of a step's lights are lit together at its end.
 *
 * Only three requests ever leave here (checked in ask()): 10 03 and 10 01 (open and close the session) and 2E D542
 * with a light function. Nothing else is written, nothing is coded.
 *
 *   const L = new LightControl({ diag, log, allowed });   // allowed() -> null (may run) or why not
 *   await L.play(show)       show = { name, beatMs, loops, steps: [[light, ...], ...] }
 *   L.stop()   L.running (the show's name or null)   L.note (what happened last)   L.restLeft() (ms)
 */
const EventEmitter = require('events');

const BDC = 0x40;
// the body controller's light function numbers
const FN = { high: 0x05, indL: 0x06, indR: 0x07, fog: 0x08, cornL: 0x09, cornR: 0x0A, brake: 0x0C, rearFog: 0x0E,
    reverse: 0x0F, parkL: 0x10, parkR: 0x11 };
const MAX_MS = 30000;       // one press plays this long at most
const REQ_MS = 200;         // about one request on the link
const LOST = 4;             // this many unanswered requests in a row end a show

/** The only requests this file sends. */
function allowedRequest(sid, d) {
    if (sid === 0x10) return d.length === 1 && (d[0] === 0x01 || d[0] === 0x03);
    if (sid === 0x2E) return d.length === 6 && d[0] === 0xD5 && d[1] === 0x42 && d[2] === 0 && Object.keys(FN).some((k) => FN[k] === d[3]);
    return false;
}

class LightControl extends EventEmitter {
    constructor(o) {
        super();
        this.diag = o.diag; this.log = o.log; this.allowed = o.allowed || (() => null);
        this.running = null; this.note = ''; this.step = null; this.restUntil = 0; this.halt = false;
        this.now = o.now || Date.now;
        this.sleep = o.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
    }
    restLeft() { return Math.max(0, this.restUntil - this.now()); }
    stop() { this.halt = true; }
    _say(t) { this.note = t; this.log.info('lights: ' + t); this.emit('change'); }

    /** One request to the body controller: its reply, or null (no answer). Throws on a request not allowed. */
    async ask(sid, data) {
        if (!allowedRequest(sid, data)) throw new Error('lights: request not allowed');
        const echo = data.slice(0, sid === 0x2E ? 2 : 1);
        const mine = (u) => (u[0] === sid + 0x40 && echo.every((b, i) => u[i + 1] === b)) || (u[0] === 0x7F && u[1] === sid);
        try { return await this.diag.physical(BDC, sid, data, 1500, mine); } catch (e) { return null; }
    }

    async play(show) {
        if (this.running) return;
        const why = this.allowed() || (this.restLeft() ? 'cooling down' : null);
        if (why) { this._say(show.name + ' not started: ' + why); return; }
        this.running = show.name; this.halt = false; this.emit('change');
        const t0 = this.now();
        let end = '', lost = 0, k = 0;
        try {
            const open = await this.ask(0x10, [0x03]);
            if (!open || open[0] !== 0x50) { end = 'the body controller did not open its session' + (open ? ' (' + nrc(open) + ')' : ''); return; }
            this._say('Playing ' + show.name);
            const total = show.steps.length * Math.max(1, show.loops || 1);
            for (; k < total; k++) {
                if (this.halt) { end = 'stopped'; break; }
                const no = this.allowed();
                if (no) { end = 'stopped: ' + no; break; }
                if (this.now() - t0 > MAX_MS) { end = 'done (30 s at most)'; break; }
                const at = this.now(), step = show.steps[k % show.steps.length].filter((l) => FN[l] !== undefined);
                for (let i = 0; i < step.length && !end; i++) {
                    // lit until the step's end: the earlier requests of a step wait for the later ones
                    const ms = Math.min(450, Math.min(show.beatMs, 150) + (step.length - 1 - i) * REQ_MS), t = Math.round(ms / 10);
                    const r = await this.ask(0x2E, [0xD5, 0x42, 0, FN[step[i]], t >> 8, t & 0xFF]);
                    if (!r) { if (++lost >= LOST) end = 'the body controller stopped answering'; continue; }
                    lost = 0;
                    if (r[0] === 0x7F) end = 'refused (' + step[i] + ', ' + nrc(r) + ')';
                }
                if (end) break;
                this.step = k % show.steps.length; this.emit('change');
                const wait = show.beatMs - (this.now() - at);
                if (wait > 0) await this.sleep(wait);
            }
            if (!end) end = 'done';
        } finally {
            await this.ask(0x10, [0x01]);
            const ran = this.now() - t0;
            this.restUntil = this.now() + Math.min(MAX_MS, Math.max(10000, ran));        // a rest as long as the run, 10-30 s
            this.running = null; this.step = null;
            this._say(show.name + ': ' + end);
        }
    }
}

const nrc = (r) => 'code ' + ('0' + ((r && r[2]) || 0).toString(16).toUpperCase()).slice(-2);

module.exports = { LightControl, FN, MAX_MS, allowedRequest };

if (require.main === module) {
    // self-check with a pretend body controller: node lights.js
    const assert = require('assert');
    const sent = [];
    let clock = 0, refuse = false;
    const diag = { physical: async (to, sid, d) => { sent.push([to, sid].concat(d)); clock += REQ_MS; return sid === 0x2E && refuse ? [0x7F, 0x2E, 0x31] : [sid + 0x40].concat(d.slice(0, 2)); } };
    const log = { info() {} };
    const mk = (allowed) => new LightControl({ diag, log, allowed, now: () => clock, sleep: async (ms) => { clock += ms; } });
    (async () => {
        const show = { name: 'Test', beatMs: 150, loops: 2, steps: [['indL'], ['high', 'fog'], []] };
        let L = mk();
        await L.play(show);
        assert.deepStrictEqual(sent[0], [0x40, 0x10, 0x03], 'session first');
        assert.deepStrictEqual(sent[sent.length - 1], [0x40, 0x10, 0x01], 'session closed last');
        const fns = sent.filter((s) => s[1] === 0x2E);
        assert.strictEqual(fns.length, 6, 'one request a light: 2 loops x 3');
        assert.deepStrictEqual(fns[1].slice(2), [0xD5, 0x42, 0, FN.high, 0, 35], 'the first light of a step is lit longest (350 ms)');
        assert.ok(/done/.test(L.note) && L.restLeft() > 0, 'a rest after');
        await L.play(show);
        assert.ok(/cooling down/.test(L.note), 'no second run while resting');
        sent.length = 0; refuse = true; L = mk();
        await L.play(show);
        assert.ok(/refused/.test(L.note) && sent[sent.length - 1][1] === 0x10, 'a refusal ends it, the session closed');
        sent.length = 0; refuse = false; L = mk(() => 'only while parked');
        await L.play(show);
        assert.strictEqual(sent.length, 0, 'not parked: nothing sent');
        assert.throws(() => { if (!allowedRequest(0x2E, [0xD5, 0x42, 0, 0x99, 0, 10])) throw new Error('x'); });
        assert.ok(!allowedRequest(0x31, [0x01]) && !allowedRequest(0x2E, [0x12, 0x34, 0, 5, 0, 1]), 'nothing else passes');
        console.log('lights.js: ok');
    })().catch((e) => { console.error(e); process.exit(1); });
}
