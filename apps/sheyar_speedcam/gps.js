'use strict';
/**
 * gps.js - the car's own position from its navigation: de.bmw.infotainment.navigation.positioning.Positioning
 * (instance Main_Instance), field currentLocation. The interface and field names are the ones bmw-hud-nav reads
 * (github.com/bigfu-99/bmw-hud-nav, MIT); seen on iDrive 7, not yet on an iDrive 8 car.
 *
 *   const gps = watch(ctx, log);
 *   gps.fix()   -> { lat, lon } while the car sent one in the last STALE_MS, else null
 *   gps.state() -> 'waiting' | 'ok' | 'error: ...'
 */
const IFACE = 'de.bmw.infotainment.navigation.positioning.Positioning';
const STALE_MS = 10000;

/** { lat, lon } anywhere in a struct (the car's may be nested: position / coordinate / ...), in degrees. */
function findLatLon(o, depth) {
    if (!o || typeof o !== 'object' || Array.isArray(o) || depth > 6) return null;
    if (o.coordinatesValid === false || o.valid === false) return null;
    const lat = Number(o.latitude != null ? o.latitude : o.lat), lon = Number(o.longitude != null ? o.longitude : o.lon);
    if ((o.latitude != null || o.lat != null) && isFinite(lat) && isFinite(lon)) {
        // some structs carry scaled integers
        for (const k of [1, 1e7, 1e6, 1e5]) {
            const a = lat / k, b = lon / k;
            if (Math.abs(a) <= 90 && Math.abs(b) <= 180) return a === 0 && b === 0 ? null : { lat: a, lon: b };
        }
        return null;
    }
    for (const k of Object.keys(o)) { const hit = findLatLon(o[k], depth + 1); if (hit) return hit; }
    return null;
}

function watch(ctx, log) {
    let last = null, at = 0, state = 'waiting', said = false;
    ctx.signals.watch(IFACE, 'Main_Instance', {
        currentLocation: (v) => {
            const p = findLatLon(v, 0);
            if (p) { last = p; at = Date.now(); state = 'ok'; }
            else if (!said) { said = true; log.info('gps: a position without coordinates: ' + JSON.stringify(v).slice(0, 300)); }
        },
    }, log, { pollMs: 2000 }).then((s) => { if (s.error) { state = 'error: ' + s.error; log.warn('gps: ' + s.error); } })
        .catch((e) => { state = 'error: ' + (e && e.message || e); });
    return {
        fix: () => (last && Date.now() - at < STALE_MS ? last : null),
        state: () => (state === 'ok' && Date.now() - at >= STALE_MS ? 'no signal' : state),
    };
}

module.exports = { watch, findLatLon };

if (require.main === module) {
    const assert = require('assert');
    assert.deepStrictEqual(findLatLon({ coordinatesValid: true, position: { latitude: 33.3, longitude: 44.4 } }, 0), { lat: 33.3, lon: 44.4 });
    assert.deepStrictEqual(findLatLon({ wgs84: { lat: 333000000, lon: 444000000 } }, 0), { lat: 33.3, lon: 44.4 });
    assert.strictEqual(findLatLon({ coordinatesValid: false, latitude: 33, longitude: 44 }, 0), null);
    assert.strictEqual(findLatLon({ latitude: 0, longitude: 0 }, 0), null);
    console.log('gps.js: ok');
}
