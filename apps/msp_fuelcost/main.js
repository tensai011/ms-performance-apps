'use strict';
/**
 * Fuel Cost by MS Performance - what each drive costs in IQD, at your own fuel price.
 *
 * In the background from the car's start (app.json "autostart"): twice a second the speed (car signal) and the
 * fuel flow (the engine unit, read-only: fuel.js) go into the trip computer (trips.js). A trip runs from the
 * engine's start until the engine has been off and the car standing for 10 minutes (a fuel stop stays one trip).
 * Saved in data/trips.json. The screen: This trip (cost, km, litres, IQD per km, L/100 km), the totals for today,
 * 7 and 30 days and the last trips; the price is set with - / + here or in Settings.
 *
 * trips.js and fuel.js are from cauliflowermossgrape/idrive7-apps (MIT), unchanged.
 */
const fs = require('fs');
const path = require('path');
const mgu = require('./kit/mgu');
const G = require('./kit/gauges');
const Car = require('./kit/car');
const { ReadOnlyDiag } = require('./kit/readonly-diag');
const FuelWatch = require('./fuel');
const { Trips, per100 } = require('./trips');
const { Kombi, backfillTrips } = require('./kombi');
const U = require('./msp_ui');

const W = 1600, TICK_MS = 500, SAVE_MS = 15000, STEP = 25;
const PAGES = ['This trip', 'History'];

function background(bg) {
    const { settings, log, dataDir } = bg;
    const file = path.join(dataDir, 'trips.json');
    let saved = null;
    try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { /* first run */ }
    const tc = new Trips(saved);
    const price = () => Number(settings.get('price')) || 0;
    tc.setPrice(price());
    settings.onChange((k) => { if (k === 'price') { tc.setPrice(price()); save(); } });

    const car = new Car(bg, ['rpm', 'speed']);
    let link = null;
    const kombi = new Kombi(bg, log);
    const fuel = new FuelWatch(bg, () => link || (link = new ReadOnlyDiag(bg.signals, log)), { diesel: () => settings.get('diesel') === true });
    let stopAll = false, lastSave = 0;
    if (bg.onPanic) bg.onPanic((on) => { stopAll = !!on; if (on) fuel.stop(); });

    function save() {
        lastSave = Date.now();
        const tmp = file + '.tmp';
        try { fs.writeFileSync(tmp, JSON.stringify(tc)); fs.renameSync(tmp, file); } catch (e) { log.warn('save: ' + e.message); }
    }
    setInterval(() => {
        const d = car.data(), now = Date.now();
        const running = typeof d.rpm === 'number' && d.rpm > 400;
        if (running && !stopAll && !d.demo) fuel.start(); else fuel.stop();
        // shortcut: the PC preview has no engine unit, so demo data burns a made-up 3 l/h + speed / 12
        let lph = d.demo ? (running ? 3 + (d.speed || 0) / 12 : 0) : fuel.value().lph, src = d.demo ? 'demo' : 'engine unit';
        // the engine unit gives nothing: the car's own trip computer average at this speed
        if (lph === null && running && !d.demo) { lph = kombi.lph(d.speed); src = 'car average'; }
        s.src = lph === null ? null : src;
        const r = tc.feed(now, { speed: d.speed, lph: lph !== null ? lph : (running ? null : 0), src, running: running ? 'running' : 'off', tank: kombi.tank });
        if (r.ended || now - lastSave > SAVE_MS) save();
    }, TICK_MS);
    // trips counted with no fuel figure (before 1.1.0, or before the car's average came): litres from that average
    function backfill() {
        const n = kombi.avg === null ? 0 : backfillTrips(tc, kombi.avg);
        if (n) { log.info('fuel: ' + n + ' trips given litres from the car\'s average ' + kombi.avg.toFixed(1) + ' L/100'); tc.ver++; save(); }
    }
    setInterval(backfill, 10000);
    const s = { tc, car, fuel, kombi, price, settings, src: null, stopAll: () => stopAll };
    return s;
}

mgu.run({
    background,
    async start(ctx) {
        const { ui, settings, log } = ctx;
        const s = ctx.background || background(Object.assign({ onPanic: ctx.onPanic }, ctx));
        let page = 0;
        const bump = (by) => {
            const v = Math.max(STEP, Math.min(5000, s.price() + by));
            settings.set('price', v, 'screen');
            return render();
        };

        function drawTrip(cv, t, top, bot) {
            const lx = 24, lw = 720, rx = lx + lw + 24, rw = W - 24 - rx, now = Date.now();
            U.panel(cv, lx, top, lw, bot - top);
            const c = s.tc.cur, start = c ? new Date(c.start) : null;
            const hm = (d) => ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
            U.title(cv, lx, top, 'FUEL COST', c ? 'THIS TRIP · SINCE ENGINE START ' + hm(start) : 'NO TRIP RIGHT NOW · LAST TRIP BELOW');
            const tr = c || s.tc.trips[s.tc.trips.length - 1] || null;
            const cost = tr ? (c ? tr.l * s.price() : s.tc.cost(tr)) : null;
            U.label(cv, lx + 26, top + 124, 'Trip cost');
            U.big(cv, lx + 26, top + 210, cost === null ? '--' : U.thousands(cost), 'IQD', 86, U.C.GOLD);
            const cols = [['Distance', tr ? tr.km.toFixed(1) : '--', 'km'], ['Fuel used', tr ? tr.l.toFixed(1) : '--', 'L'],
                ['Per km', tr && cost !== null && tr.km >= 0.5 ? U.thousands(cost / tr.km) : '--', 'IQD'],
                ['Average', tr && per100(tr.km, tr.l) !== null ? per100(tr.km, tr.l).toFixed(1) : '--', 'L/100']];
            cols.forEach(([k, v, u], i) => {
                const x = lx + 26 + i * 170;
                U.label(cv, x, top + 262, k);
                U.big(cv, x, top + 304, v, u, 36);
            });
            cv.fillRect(lx + 26, bot - 112, lw - 52, 2, '#26292f');
            // the price, with - / + (25 IQD a step)
            cv.text('Fuel price', lx + 26, bot - 54, 18, U.C.TEXT);
            U.button(cv, lx + 150, bot - 86, 56, 50, '-', () => bump(-STEP), 'p.minus', { size: 26 });
            cv.text(U.thousands(s.price()) + ' IQD / L', lx + 330, bot - 52, 26, U.C.CREAM, { font: 'bold', align: 'center', literal: true });
            U.button(cv, lx + 450, bot - 86, 56, 50, '+', () => bump(STEP), 'p.plus', { size: 26 });
            const f = s.fuel.value().lph, d = s.car.data();
            const st = s.stopAll() ? ['Stop all is on: not counting', U.C.ORANGE] : d.demo ? ['Demo data (no car)', U.C.DIM]
                : f !== null ? ['Fuel rate from the engine unit', U.C.GREEN]
                    : s.src === 'car average' ? ['Litres from the car\'s average ' + s.kombi.avg.toFixed(1) + ' L/100', U.C.GOLD]
                        : s.fuel.fails >= 3 ? ['No fuel figure from the car yet', U.C.ORANGE]
                    : typeof d.rpm === 'number' && d.rpm > 400 ? ['Reading the fuel rate...', U.C.GOLD] : ['Waiting for the engine', U.C.DIM];
            U.status(cv, lx + 540, bot - 54, st[0], st[1]);

            U.panel(cv, rx, top, rw, bot - top);
            const tw = (rw - 48 - 2 * 14) / 3;
            [['Today', 'today'], ['This week', 'week'], ['This month', 'month']].forEach(([k, kind], i) => {
                const x = rx + 24 + i * (tw + 14), tot = s.tc.total(kind, now);
                cv.fillRect(x, top + 26, tw, 86, U.C.TILE);
                U.label(cv, x + 16, top + 54, k);
                U.big(cv, x + 16, top + 96, tot.cost === null ? '--' : U.thousands(tot.cost), 'IQD', 30);
            });
            // the tank, from the cluster: litres left, the range, and what a full tank of that costs
            const k = s.kombi, tx = rx + 24, ty = top + 126;
            cv.fillRect(tx, ty, rw - 48, 70, U.C.TILE);
            U.label(cv, tx + 16, ty + 28, 'Fuel left');
            cv.text(k.tank === null ? '--' : k.tank + ' L', tx + 16, ty + 60, 26, U.C.CREAM, { font: 'bold', literal: true });
            U.label(cv, tx + 200, ty + 28, 'Range');
            cv.text(k.range === null ? '--' : U.thousands(k.range) + ' km', tx + 200, ty + 60, 26, U.C.CREAM, { font: 'bold', literal: true });
            U.label(cv, tx + 400, ty + 28, 'Worth');
            cv.text(k.tank === null ? '--' : U.thousands(k.tank * s.price()) + ' IQD', tx + 400, ty + 60, 26, U.C.CREAM, { font: 'bold', literal: true });
            drawList(cv, rx + 24, top + 214, rw - 48, 3);
        }

        function drawList(cv, x, y, w, n) {
            U.label(cv, x, y, 'Last trips');
            const cols = [['WHEN', 0, 'left'], ['KM', 0.42, 'right'], ['LITRES', 0.56, 'right'], ['COST', 0.78, 'right'], ['PER KM', 1, 'right']];
            cols.forEach(([h, f, a]) => cv.text(h, x + f * w - (a === 'right' ? 8 : -8), y + 34, 14, U.C.DIM, { align: a, literal: true }));
            const list = s.tc.trips.slice().reverse().slice(0, n);
            if (!list.length) cv.text('No trips yet: the first one is counted from the next engine start.', x + 8, y + 84, 18, U.C.DIM);
            const today = new Date().toDateString(), yest = new Date(Date.now() - 86400000).toDateString();
            list.forEach((tr, i) => {
                const ry = y + 48 + i * 56, d = new Date(tr.start), cost = s.tc.cost(tr);
                cv.fillRect(x, ry, w, 1, '#2c2f35');
                const day = d.toDateString() === today ? 'Today' : d.toDateString() === yest ? 'Yesterday' : d.getDate() + '/' + (d.getMonth() + 1);
                const vals = [day + ' ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2), tr.km.toFixed(1), tr.l.toFixed(1),
                    cost === null ? '--' : U.thousands(cost) + ' IQD', cost === null || tr.km < 0.5 ? '--' : U.thousands(cost / tr.km) + ' IQD'];
                cols.forEach(([, f, a], k) => cv.text(vals[k], x + f * w - (a === 'right' ? 8 : -8), ry + 37, 20, U.C.CREAM, { align: a, literal: true }));
            });
        }

        function drawHistory(cv, t, top, bot) {
            const lx = 24, lw = W - 48, now = Date.now();
            U.panel(cv, lx, top, lw, bot - top);
            const all = s.tc.total('all', now), last = s.tc.trips.length;
            const tiles = [['30 days', s.tc.total('month', now)], ['7 days', s.tc.total('week', now)], ['Since install', all]];
            const tw = (lw - 48 - 2 * 14) / 3;
            tiles.forEach(([k, tot], i) => {
                const x = lx + 24 + i * (tw + 14);
                cv.fillRect(x, top + 26, tw, 120, U.C.TILE);
                U.label(cv, x + 16, top + 54, k);
                U.big(cv, x + 16, top + 96, tot.cost === null ? '--' : U.thousands(tot.cost), 'IQD', 30);
                cv.text(tot.km.toFixed(0) + ' km · ' + tot.l.toFixed(0) + ' L' + (tot.km >= 1 && tot.cost !== null ? ' · ' + U.thousands(tot.cost / tot.km) + ' IQD/km' : ''), x + 16, top + 128, 16, U.C.DIM, { literal: true });
            });
            drawList(cv, lx + 24, top + 180, lw - 48, Math.min(5, Math.max(last, 1)));
        }

        async function render() {
            const t = ctx.theme();
            const cv = ctx.canvas(W, 520).clear(t.bg);
            const top = G.TOP + 18, bot = G.pageBottom(cv) - 8;
            if (page === 1) drawHistory(cv, t, top, bot); else drawTrip(cv, t, top, bot);
            G.frame(cv, t, PAGES, page, [U.BADGE]);
            await ui.image('MAIN_GFX', cv);
        }
        const go = (i) => { page = i; return render(); };
        ui.onClick('BTN_PAGE', () => go((page + 1) % PAGES.length));
        ctx.onTab((i) => go(i));
        settings.onChange(() => render());
        ctx.loop('MAIN', 2, render);
        render().catch((e) => log.warn('first render: ' + e));
    },
});
