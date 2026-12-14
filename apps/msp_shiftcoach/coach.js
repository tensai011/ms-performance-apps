'use strict';
/**
 * coach.js - what the Shift Coach shows, from the revs, the speed and the gear. No car access: pure logic.
 *
 *   const c = new Coach();
 *   c.feed(now, { rpm, speed, gear }, { shift, launch, window })
 *     -> { mode: 'off' | 'launch' | 'shift', fill (0..1), inWindow, flash, rpm, gear }   what the HUD draws
 *   c.log  the last shifts and launches, newest first: { kind: 'shift' | 'launch', from, to, rpm, delta, grade }
 *
 * Launch: standing (under 1 km/h) with the revs held over 1,500: the lights fill up to the launch revs and go all
 * green within +/- window. Pulling away (over 5 km/h within 3 s) logs the revs held last.
 * Shift: moving, the lights fill over the last 2,000 rpm before the shift point and flash red from it. A gear up
 * from over 4,000 rpm logs the highest revs of the last second against the shift point.
 */
const RANGE = 2000, SHOW_FROM = 1500, KEEP = 6, PERFECT = 150;

class Coach {
    constructor() { this.log = []; this.peak = []; this.lastGear = null; this.held = null; }

    feed(now, d, set) {
        const rpm = typeof d.rpm === 'number' ? d.rpm : null, v = typeof d.speed === 'number' ? d.speed : null;
        const gear = typeof d.gear === 'number' && d.gear > 0 ? d.gear : null;
        const out = { mode: 'off', fill: 0, inWindow: false, flash: false, rpm, gear };
        if (rpm === null || v === null) return out;
        // the revs of the last second, for the shift's rpm (the gear signal comes a moment after the shift)
        this.peak.push([now, rpm]);
        while (this.peak.length && now - this.peak[0][0] > 1000) this.peak.shift();
        if (gear !== null && this.lastGear !== null && gear === this.lastGear + 1) {
            const top = Math.max.apply(null, this.peak.map((p) => p[1]));
            if (top > 4000) this._add({ kind: 'shift', from: this.lastGear, to: gear, rpm: top, delta: top - set.shift }, PERFECT);
        }
        if (gear !== null) this.lastGear = gear;

        if (v < 1) {
            if (rpm > SHOW_FROM) { this.held = { rpm, t: now }; }
            else this.held = null;
            if (rpm <= SHOW_FROM) return out;
            out.mode = 'launch';
            out.fill = Math.min(1, (rpm - SHOW_FROM) / Math.max(1, set.launch - SHOW_FROM));
            out.inWindow = Math.abs(rpm - set.launch) <= set.window;
            return out;
        }
        if (this.held && v > 5) {
            if (now - this.held.t < 3000) this._add({ kind: 'launch', rpm: this.held.rpm, delta: this.held.rpm - set.launch }, set.window);
            this.held = null;
        }
        if (rpm < set.shift - RANGE) return out;
        out.mode = 'shift';
        out.fill = Math.min(1, (rpm - (set.shift - RANGE)) / RANGE);
        out.flash = rpm >= set.shift;
        return out;
    }

    _add(e, ok) {
        const a = Math.abs(Math.round(e.delta / 10) * 10);
        e.grade = Math.abs(e.delta) <= ok ? (e.kind === 'launch' ? 'in the window' : 'perfect') : a + (e.delta < 0 ? ' early' : ' late');
        if (e.kind === 'launch' && Math.abs(e.delta) > ok) e.grade = a + (e.delta < 0 ? ' low' : ' high');
        e.good = Math.abs(e.delta) <= ok;
        this.log.unshift(e);
        if (this.log.length > KEEP) this.log.pop();
    }
}

module.exports = { Coach, RANGE, SHOW_FROM };

if (require.main === module) {
    // self-check: node coach.js
    const assert = require('assert');
    const c = new Coach(), set = { shift: 6500, launch: 3000, window: 200 };
    let t = 0;
    assert.strictEqual(c.feed(t, { rpm: 900, speed: 0, gear: 1 }, set).mode, 'off');
    const l = c.feed(t += 100, { rpm: 3050, speed: 0, gear: 1 }, set);
    assert(l.mode === 'launch' && l.inWindow, 'launch window');
    c.feed(t += 500, { rpm: 3500, speed: 8, gear: 1 }, set);
    assert(c.log[0].kind === 'launch' && c.log[0].good, 'launch logged');
    const s = c.feed(t += 100, { rpm: 6550, speed: 50, gear: 1 }, set);
    assert(s.mode === 'shift' && s.flash, 'flash at the shift point');
    c.feed(t += 100, { rpm: 4600, speed: 52, gear: 2 }, set);
    assert(c.log[0].kind === 'shift' && c.log[0].grade === 'perfect', 'shift graded ' + c.log[0].grade);
    for (let r = 4600; r <= 6200; r += 200) c.feed(t += 100, { rpm: r, speed: 80, gear: 2 }, set);
    c.feed(t += 100, { rpm: 4300, speed: 82, gear: 3 }, set);
    assert.strictEqual(c.log[0].grade, '300 early');
    console.log('coach.js: ok');
}
