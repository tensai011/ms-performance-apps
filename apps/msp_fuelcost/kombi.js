'use strict';
/**
 * kombi.js - what the instrument cluster knows about fuel, read only (KombiIF, the fields cauliflowermossgrape's
 * Live Data reads, MIT): the litres in the tank, the range, and the car's own trip computer average consumption.
 *
 *   const k = new Kombi(bg, log);   k.tank (litres or null)  k.range (km or null)  k.avg (L/100 km or null)
 *   k.lph(kmh)  the fuel rate from that average at this speed (null when the average is not known)
 *
 * Used when the engine unit gives no fuel rate: a trip's litres are then its kilometres at the car's own average,
 * the figure the cluster shows (so per trip it is that average, not this drive's own). Standing counts nothing: the
 * average per km already holds the car's idling, so counting it again would charge it twice (and the cost would climb
 * while parked with the engine on).
 */
const KOMBI = 'de.bmw.infotainment.KombiIF';
// the cluster's consumption unit: its name or number -> L/100 km from the shown value
const TO_L100 = { VERBRAUCH_IN_L_S_100KM: (x) => x, 1: (x) => x, VERBRAUCH_IN_KM_S_L: (x) => 100 / x, 4: (x) => 100 / x,
    VERBRAUCH_IN_MPG_UK: (x) => 282.481 / x, 2: (x) => 282.481 / x, VERBRAUCH_IN_MPG_US: (x) => 235.215 / x, 3: (x) => 235.215 / x };

/** L/100 km from the cluster's average (raw x 0.1, in its unit), or null when it is not a usable number */
function avgL100(raw, unit) {
    const n = Number(raw);
    if (!isFinite(n) || n <= 0 || n >= 65535) return null;
    const f = TO_L100[unit] || TO_L100[1], v = f(n / 10);
    return v >= 2 && v <= 40 ? v : null;
}

class Kombi {
    constructor(bg, log) {
        this.tank = null; this.range = null; this.avg = null; this.raw = 0;
        const once = (k, v) => { if (this.raw++ < 6) log.info('kombi ' + k + ': ' + JSON.stringify(v).slice(0, 240)); };
        bg.signals.watch(KOMBI, '1', {
            statusRangeTankStatus: (v) => {
                once('tank', v);
                const l = Number(v && v.fluidLevelFuelTank), r = Number(v && v.range);
                if (isFinite(l) && l > 0 && l < 255) this.tank = l;
                if (isFinite(r) && r >= 0 && r < 4095) this.range = r;
            },
            statusBordcomputerAverage: (v) => {
                once('average', v);
                const a = avgL100(v && v.consumptionAverage1BC1, v && v.statusUnitOfMeasurementConsumptionBC);
                if (a !== null) this.avg = a;
            },
        }, log).catch((e) => log.warn('kombi: ' + (e && e.message || e)));
    }
    lph(kmh) {
        if (this.avg === null) return null;
        return typeof kmh === 'number' && kmh > 3 ? this.avg * kmh / 100 : 0;
    }
}

/**
 * Trips of tc (trips.js) with no litres: their km at avg L/100 km, added to the day and overall totals too; once a
 * trip (tr.est). The trip going on as well. Returns how many were given litres.
 */
function backfillTrips(tc, avg) {
    const { dayKey } = require('./trips');
    let n = 0;
    const fix = (tr) => {
        if (tr.est || tr.l >= 0.01 || !(tr.km >= 0.1)) return 0;
        const add = tr.km * avg / 100;
        tr.l += add; tr.est = true; n++;
        return add;
    };
    tc.trips.forEach((tr) => {
        const add = fix(tr);
        if (add) [tc.days[dayKey(tr.start)], tc.all].forEach((t) => { if (t) { t.l += add; if (tr.price) t.cost += add * tr.price; else t.lNp += add; } });
    });
    if (tc.cur) fix(tc.cur);
    return n;
}

module.exports = { Kombi, avgL100, backfillTrips };

if (require.main === module) {
    const assert = require('assert');
    assert.strictEqual(avgL100(98, 'VERBRAUCH_IN_L_S_100KM'), 9.8);
    assert.strictEqual(Math.round(avgL100(100, 4) * 10) / 10, 10);       // 10 km/l
    assert.strictEqual(avgL100(65535, 1), null);
    assert.strictEqual(avgL100(0, 1), null);
    const { Trips } = require('./trips');
    const tc = new Trips({ price: 1250 }), t0 = Date.parse('2026-12-14T10:00:00');
    tc.feed(t0, { speed: 60, lph: null, running: 'running' });
    for (let t = t0 + 500; t <= t0 + 600000; t += 500) tc.feed(t, { speed: 60, lph: null, running: 'running' });     // 10 km, no fuel
    tc.finish();
    assert.strictEqual(tc.trips[0].l, 0);
    assert.strictEqual(backfillTrips(tc, 10), 1);
    assert.ok(Math.abs(tc.trips[0].l - 1) < 0.01 && Math.abs(tc.total('today', t0).cost - 1250) < 15, 'backfilled: 1 L, 1250 IQD');
    assert.strictEqual(backfillTrips(tc, 10), 0, 'once');
    // standing with the engine on counts nothing from the average
    assert.strictEqual(Object.assign(new Kombi({ signals: { watch: () => Promise.resolve() } }, { info() {} }), { avg: 9 }).lph(0), 0);
    console.log('kombi.js: ok');
}
