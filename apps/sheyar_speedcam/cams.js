'use strict';
/**
 * cams.js - which speed camera is ahead, how far, and when to beep. Pure: positions in, an alert out.
 *
 *   const t = new Tracker({ showM: 800, beeps: [500, 200] });
 *   const a = t.update(cameras, { lat, lon }, speedKmh, Date.now());
 *   a -> null, or { cam, dist, limit, over, beep }   beep: 0 none, 1 the first (500 m), 2 the second (200 m)
 *
 * A camera counts as ahead while it is within showM and within AHEAD_DEG of the way the car is going (the heading
 * comes from the car's own positions, once it has moved MOVE_M). It is passed once it is behind the car or
 * further than PASSED_M past the closest the car came; it then stays quiet until the car is SHOW_AGAIN_M away.
 */

const R = 6371000;
const AHEAD_DEG = 35, MOVE_M = 15, PASSED_M = 40, SHOW_AGAIN_M = 1500;
const rad = (d) => d * Math.PI / 180;

function distance(a, b) {
    const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
/** Degrees clockwise from north, a to b. */
function bearing(a, b) {
    const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
    const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}
const angleDiff = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };

/** OSM maxspeed ("80", "50 mph", "IQ:urban") -> km/h or null. */
function parseLimit(s) {
    const m = /^\s*(\d+)\s*(mph)?\s*$/i.exec(String(s == null ? '' : s));
    if (!m) return null;
    const n = Number(m[1]);
    return n > 0 && n < 300 ? Math.round(m[2] ? n * 1.609 : n) : null;
}

class Tracker {
    constructor(opts) {
        this.showM = (opts && opts.showM) || 800;
        this.beeps = (opts && opts.beeps) || [500, 200];
        this.prev = null; this.heading = null;
        this.cur = null;            // { cam, closest, beeped }
        this.quiet = new Map();     // passed cameras -> kept quiet until far again
    }
    update(cams, pos, speed) {
        if (!pos) return null;
        if (!this.prev) this.prev = pos;
        else if (distance(this.prev, pos) >= MOVE_M) { this.heading = bearing(this.prev, pos); this.prev = pos; }
        this.quiet.forEach((v, cam) => { if (distance(pos, cam) > SHOW_AGAIN_M) this.quiet.delete(cam); });

        if (this.cur) {
            const c = this.cur, d = distance(pos, c.cam);
            const behind = this.heading != null && d > 30 && angleDiff(bearing(pos, c.cam), this.heading) > 100;
            if (d > this.showM + 100 || behind || d > c.closest + PASSED_M) { this.quiet.set(c.cam, true); this.cur = null; }
            else c.closest = Math.min(c.closest, d);
        }
        if (!this.cur && this.heading != null) {
            let best = null, bestD = Infinity;
            for (const cam of cams) {
                if (this.quiet.has(cam) || Math.abs(cam.lat - pos.lat) > 0.02 || Math.abs(cam.lon - pos.lon) > 0.03) continue;
                const d = distance(pos, cam);
                if (d < bestD && d <= this.showM && angleDiff(bearing(pos, cam), this.heading) <= AHEAD_DEG) { best = cam; bestD = d; }
            }
            // shortcut: the camera's facing (OSM `direction`) is not checked, so one for the other side also alerts; add it if that annoys
            if (best) this.cur = { cam: best, closest: bestD, beeped: this.beeps.filter((b) => bestD <= b - 50).length };
        }
        if (!this.cur) return null;
        const c = this.cur, dist = distance(pos, c.cam);
        let beep = 0;
        while (c.beeped < this.beeps.length && dist <= this.beeps[c.beeped]) beep = ++c.beeped;
        const limit = c.cam.limit || null;
        return { cam: c.cam, dist, limit, over: limit != null && speed != null && speed > limit, beep };
    }
}

module.exports = { Tracker, distance, bearing, parseLimit };

if (require.main === module) {
    const assert = require('assert');
    // a point `m` metres north of a start
    const north = (p, m) => ({ lat: p.lat + m / 111195, lon: p.lon });
    const start = { lat: 33.3152, lon: 44.3661 };   // Baghdad
    const cam = Object.assign(north(start, 1000), { limit: 80 });
    const side = { lat: start.lat, lon: start.lon + 0.004 };   // 370 m east: never ahead going north
    assert(Math.abs(distance(start, north(start, 1000)) - 1000) < 2, 'distance');
    assert(Math.abs(bearing(start, north(start, 100))) < 0.5, 'bearing north');
    assert.strictEqual(parseLimit('80'), 80); assert.strictEqual(parseLimit('50 mph'), 80); assert.strictEqual(parseLimit('IQ:urban'), null);

    const t = new Tracker({ showM: 800, beeps: [500, 200] });
    const seen = [];
    for (let m = 0; m <= 1300; m += 20) {
        const a = t.update([cam, side], north(start, m), m < 900 ? 90 : 70);
        seen.push({ m, a });
    }
    const at = (m) => seen.find((s) => s.m === m).a;
    assert.strictEqual(at(100), null, 'not shown at 900 m');
    assert(at(220) && at(220).cam === cam, 'shown at 780 m');
    assert(at(220).over === true, 'red at 90 over 80');
    const beeps = seen.filter((s) => s.a && s.a.beep).map((s) => [s.m, s.a.beep]);
    assert.deepStrictEqual(beeps, [[500, 1], [800, 2]], 'one beep at 500 m, one at 200 m: ' + JSON.stringify(beeps));
    assert(at(920) && at(920).over === false, 'not red at 70');
    assert.strictEqual(at(1100), null, 'gone once passed');
    assert(!seen.some((s) => s.a && s.a.cam === side), 'a camera off to the side never shows');

    // driving away from a camera: never shown
    const t2 = new Tracker({});
    for (let m = 0; m <= 600; m += 20) assert.strictEqual(t2.update([cam], north(start, 900 - m), 50), null, 'behind');
    console.log('cams.js: ok');
}
