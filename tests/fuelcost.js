'use strict';
// Fuel Cost self-check: the trip computer's cost in IQD. node tests/fuelcost.js [dir] -> also writes dir/trips.json (preview data)
const assert = require('assert');
const fs = require('fs'), path = require('path');
const { Trips } = require('../apps/msp_fuelcost/trips');

const tc = new Trips(null);
tc.setPrice(1250);
let t = Date.UTC(2026, 11, 14, 5, 0, 0);
// 20 minutes at 60 km/h burning 6 l/h: 20 km, 2 l, 2,500 IQD
for (let i = 0; i <= 2400; i++) { tc.feed(t, { speed: 60, lph: 6, running: 'running' }); t += 500; }
tc.feed(t + 11 * 60000, { speed: 0, lph: 0, running: 'off' });      // engine off 11 min: the trip ends
const tr = tc.trips[0];
assert(Math.abs(tr.km - 20) < 0.05, 'km ' + tr.km);
assert(Math.abs(tr.l - 2) < 0.01, 'litres ' + tr.l);
assert(Math.abs(tc.cost(tr) - 2500) < 15, 'cost ' + tc.cost(tr));
// a new price leaves the old trip at its own price
tc.setPrice(1500);
assert(Math.abs(tc.cost(tr) - 2500) < 15, 'old trip keeps its price');
console.log('fuelcost: ok (20 km, 2 L, ' + Math.round(tc.cost(tr)) + ' IQD)');

if (process.argv[2]) {
    const p = new Trips(null), now = Date.now(), H = 3600000;
    p.setPrice(1250);
    [[-26, 9.8, 1.9], [-18, 64.5, 7.1], [-6, 21, 3.4], [-2, 18.2, 2.6]].forEach(([h, km, l]) => {
        const s = now + h * H;
        p.trips.push({ start: s, end: s + 20 * 60000, km, l, price: 1250 });
        const d = new Date(s), k = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
        const day = p.days[k] || (p.days[k] = { n: 0, km: 0, l: 0, cost: 0, lNp: 0 });
        day.n++; day.km += km; day.l += l; day.cost += l * 1250;
        p.all.n++; p.all.km += km; p.all.l += l; p.all.cost += l * 1250;
    });
    p.cur = { start: now - 30 * 60000, end: now, km: 23.4, l: 3.88, lIdle: 0, driveMs: 0, idleMs: 0, noFuelMs: 0, vmax: 0, src: {} };
    fs.writeFileSync(path.join(process.argv[2], 'trips.json'), JSON.stringify(p));
}
