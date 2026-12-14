'use strict';
/**
 * welcome.js - when the Welcome Show plays, from the car's own state (kit/condition.js numbers). Pure logic.
 *
 *   const w = new Trigger({ lastAt });     // lastAt: when it last played (kept across restarts, for the 15 minutes)
 *   w.feed(now, condition) -> 'play' | 'stop' | null
 *
 * Plays when someone gets in after the car was locked and left: the state goes from parked (1-3) to someone in the
 * car (5, WOHNEN). The head unit itself may only wake with the door, so a first state of 5 seen in the first
 * 90 s after the app started counts too. Never more than once in 15 minutes. Stops as soon as the car starts
 * (8 and up: starting, ready to drive), so it only ever runs parked with the engine off.
 */
const GAP_MS = 15 * 60000, BOOT_MS = 90000;

class Trigger {
    constructor(o) {
        this.lastAt = (o && o.lastAt) || -Infinity;
        this.startT = o && typeof o.startT === 'number' ? o.startT : Date.now();
        this.prev = undefined;
    }
    feed(now, n) {
        if (typeof n !== 'number') return null;
        const prev = this.prev;
        this.prev = n;
        if (n >= 8) return 'stop';
        if (n !== 5 || prev === 5) return null;
        const fromParked = prev >= 1 && prev <= 3, fresh = prev === undefined && now - this.startT < BOOT_MS;
        if (!fromParked && !fresh) return null;
        if (now - this.lastAt < GAP_MS) return null;
        this.lastAt = now;
        return 'play';
    }
}

module.exports = { Trigger, GAP_MS };

if (require.main === module) {
    const assert = require('assert');
    let w = new Trigger({ startT: 0 });
    assert.strictEqual(w.feed(1000, 2), null);
    assert.strictEqual(w.feed(2000, 5), 'play', 'parked -> someone in');
    assert.strictEqual(w.feed(3000, 10), 'stop', 'engine start stops it');
    w.feed(4000, 2);
    assert.strictEqual(w.feed(5000, 5), null, 'not again within 15 min');
    w.feed(6000, 2);
    assert.strictEqual(w.feed(GAP_MS + 7000, 5), 'play', 'again after 15 min');
    w = new Trigger({ startT: 0 });
    assert.strictEqual(w.feed(20000, 5), 'play', 'head unit woke with the door');
    w = new Trigger({ startT: 0 });
    assert.strictEqual(w.feed(200000, 5), null, 'a late start is not an unlock');
    assert.strictEqual(new Trigger({ startT: 0 }).feed(1000, 7), null, 'ignition on is not a welcome');
    console.log('welcome.js: ok');
}
