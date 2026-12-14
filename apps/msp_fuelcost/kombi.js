'use strict';
/**
 * kombi.js - what the instrument cluster knows about fuel, read only (KombiIF, the fields cauliflowermossgrape's
 * Live Data reads, MIT): the litres in the tank, the range, and the car's own trip computer average consumption.
 *
 *   const k = new Kombi(bg, log);   k.tank (litres or null)  k.range (km or null)  k.avg (L/100 km or null)
 *   k.lph(kmh)  the fuel rate from that average at this speed (null when the average is not known)
 *
 * Used when the engine unit gives no fuel rate: a trip's litres are then its kilometres at the car's own average,
 * the figure the cluster shows (so per trip it is that average, not this drive's own).
 */
const KOMBI = 'de.bmw.infotainment.KombiIF';
const IDLE_LPH = 0.9;        // shortcut: a 6-cylinder petrol at idle, about 0.9 l/h; the average has no idle figure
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
        return typeof kmh === 'number' && kmh > 3 ? this.avg * kmh / 100 : IDLE_LPH;
    }
}

module.exports = { Kombi, avgL100 };

if (require.main === module) {
    const assert = require('assert');
    assert.strictEqual(avgL100(98, 'VERBRAUCH_IN_L_S_100KM'), 9.8);
    assert.strictEqual(Math.round(avgL100(100, 4) * 10) / 10, 10);       // 10 km/l
    assert.strictEqual(avgL100(65535, 1), null);
    assert.strictEqual(avgL100(0, 1), null);
    console.log('kombi.js: ok');
}
