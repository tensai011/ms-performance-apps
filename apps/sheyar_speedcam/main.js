'use strict';
/**
 * Speed Cameras - warns of speed cameras ahead on the head-up display.
 *
 * In the background from the car's start (app.json "autostart"), every second: the car's GPS position (gps.js)
 * and speed, against the camera list (list.js: OpenStreetMap's for Iraq, downloaded in the car, plus the driver's
 * own). A camera ahead within the set distance shows on the HUD (hud.js) with its distance and limit, red while
 * the car is faster; BMW's gong sounds once at 500 m and twice at 200 m. The app's screen shows the same card,
 * what the app sees, and the buttons to add or remove a camera.
 */
const mgu = require('./kit/mgu');
const G = require('./kit/gauges');
const { Tracker } = require('./cams');
const { List } = require('./list');
const { Hud, draw, CW, CH } = require('./hud');

const W = 1600, H = 520, TICK_MS = 1000, WEEK = 7 * 24 * 3600 * 1000;
const GONG = 'de.bmw.infotainment.gp.gongplayer.IGPCommand';
// BMW's own gong: the request Maps on cluster's green-light alert sends (identifier 208)
const GONG_CALL = { location: 0, identifier: 208, duration: 0, type: 16, distance: 0, angle: 0 };

async function background(bg) {
    const { settings, log, signals } = bg;
    const speed = require('./kit/parked').watch(bg, log);
    const gps = require('./gps').watch(bg, log);
    const list = new List(bg.dataDir, log);
    const hud = new Hud(log);
    const num = (k) => Number(settings.get(k)) || null;
    const showM = () => num('showM') || 800;
    const s = { speed, gps, list, hud, alert: null, testAt: -Infinity, note: '', updating: false, stopAll: false, showM, num };
    let tracker = new Tracker({ showM: showM() }), gong = null, handle = 80;

    if (settings.get('hud')) hud.start();
    signals.proxy(GONG, '1').then((p) => { gong = p; }).catch((e) => log.warn('gong: ' + (e && e.message || e)));
    function beep(times) {
        if (!gong || !settings.get('beep') || typeof signals.call !== 'function') return;
        for (let i = 0; i < times; i++) setTimeout(() => {
            handle = (handle + 1) & 255;
            Promise.resolve(signals.call(gong, 'requestGong', Object.assign({ handle }, GONG_CALL), 2500))
                .catch((e) => log.warn('gong: ' + (e && e.message || e)));
        }, i * 700);
    }

    s.update = async (why) => {
        if (s.updating) return;
        s.updating = true; s.note = 'Updating the camera list...';
        try { s.note = 'Camera list updated: ' + (await list.download()) + ' cameras from OpenStreetMap'; }
        catch (e) { s.note = 'Could not update the list (' + String(e && e.message || e).slice(0, 60) + ')'; log.warn('update (' + why + '): ' + s.note); }
        s.updating = false;
    };
    // 20 s after the start and then hourly: a list older than a week is downloaded again, when the car has internet
    const auto = () => { if (settings.get('autoUpdate') && list.age() > WEEK) s.update('auto'); };
    setTimeout(auto, 20000);
    setInterval(auto, 3600 * 1000);

    settings.onChange(() => {
        tracker = new Tracker({ showM: showM() });
        if (settings.get('hud') && !hud.cr) hud.start();
    });
    bg.onPanic((on) => { s.stopAll = !!on; });
    setInterval(() => {
        const a = s.stopAll ? null : tracker.update(list.all(), gps.fix(), speed.speed());
        if (a && a.beep) beep(a.beep);
        // Test the HUD: a made-up camera 600 m ahead coming closer for 6 s, so the HUD can be checked parked
        const t = (Date.now() - s.testAt) / 6000;
        const shown = !a && t >= 0 && t < 1 ? { cam: null, dist: Math.round(600 * (1 - t)), limit: 80, over: false, beep: 0, test: true } : a;
        s.alert = shown;
        hud.show(settings.get('hud') ? shown : null, showM());
    }, TICK_MS);
    return s;
}

mgu.run({
    background,
    async start(ctx) {
        const { ui, settings, log } = ctx;
        // the background runs from the car's start; started with the screen where it did not (a PC preview)
        const s = ctx.background || await background(Object.assign({ onPanic: ctx.onPanic || (() => {}) }, ctx));
        const say = (n) => { s.note = n; return render(); };
        ui.onClick('BTN_ADD', () => {
            const p = s.gps.fix(), lim = s.num('myLimit');
            if (!p) return say('No GPS position yet');
            s.list.add(p, lim);
            return say('Camera added here' + (lim ? ', limit ' + lim : ''));
        });
        ui.onClick('BTN_REMOVE', () => {
            const p = s.gps.fix();
            if (!p) return say('No GPS position yet');
            return say(s.list.removeNear(p) ? 'Your camera here was removed' : 'None of your cameras within 100 m');
        });
        ui.onClick('BTN_HUDTEST', () => { if (settings.get('hud') && !s.hud.cr) s.hud.start(); s.testAt = Date.now(); return say(settings.get('hud') ? 'HUD test: a made-up camera for 6 s' : 'The HUD is off in Settings'); });
        ui.onClick('BTN_UPDATE', () => { s.update('button'); return render(); });

        async function render() {
            const t = ctx.theme();
            const cv = ctx.canvas(W, H).clear(t.bg);
            const top = G.TOP + 20;
            G.panel(cv, t, 40, top, 760, 400, 'Camera ahead');
            if (s.alert) {
                // the HUD's card, on black as the HUD shows it
                cv.fillRect(90, top + 100, CW * 2, CH * 2, '#000000');
                draw(s.alert, s.showM(), cv, 90, top + 100, 2);
            } else cv.text(s.stopAll ? 'Stop all is on' : 'No camera ahead', 420, top + 220, 40, t.dim, { align: 'center', font: 'bold' });

            G.panel(cv, t, 840, top, 720, 400, 'Status');
            const sp = s.speed.speed(), cams = s.list.all(), mine = cams.filter((c) => c.mine).length;
            const age = s.list.age() === Infinity ? 'never downloaded' : 'updated ' + Math.floor(s.list.age() / 86400000) + ' days ago';
            const rows = [
                ['GPS', s.gps.state()],
                ['Speed', sp == null ? 'waiting' : Math.round(sp) + ' km/h'],
                ['HUD', settings.get('hud') ? s.hud.state() : 'off in Settings'],
                ['Cameras', (cams.length - mine) + ' from OpenStreetMap, ' + mine + ' yours'],
                ['List', s.updating ? 'updating...' : age],
            ];
            rows.forEach(([k, v], i) => {
                cv.text(k, 880, top + 90 + i * 52, 24, t.dim);
                cv.text(String(v), 1040, top + 90 + i * 52, 24, /^(off|error)/.test(String(v)) ? t.crit : t.text, { literal: true });
            });
            cv.text(s.note, 880, top + 370, 20, t.dim, { literal: true });
            await ui.image('MAIN_GFX', cv);
        }
        ctx.loop('MAIN', 2, render);
        render().catch((e) => log.warn('first render: ' + e));
    },
});
