'use strict';
/**
 * Shift Coach by MS Performance - the best shift point and launch revs as lights on the head-up display.
 *
 * In the background from the car's start (app.json "autostart"), 20 times a second: the revs, speed and gear
 * (kit/car.js) go into coach.js, and hud.js draws its lights on the HUD (Cluster renderer, as Speed Cameras):
 *   standing with the revs held: LAUNCH, the lights all green within +/- 200 rpm of the launch revs
 *   moving: the lights fill over the last 2,000 rpm and flash red with SHIFT at the shift point
 * Nothing shows below that, so the HUD stays clean. It only shows lights: it never touches the engine or gearbox.
 * The screen: the settings with - / +, the revs and gear now, the lights as the HUD has them, the last shifts graded.
 */
const mgu = require('./kit/mgu');
const G = require('./kit/gauges');
const Car = require('./kit/car');
const { Coach } = require('./coach');
const { Hud, draw, CW, CH } = require('./hud');
const U = require('./msp_ui');

const W = 1600, TICK_MS = 50, BLINK_MS = 120;

function background(bg) {
    const { settings, log } = bg;
    const car = new Car(bg, ['rpm', 'speed', 'gear']);
    const coach = new Coach(), hud = new Hud(log);
    const set = () => ({ shift: Number(settings.get('shiftRpm')) || 6500, launch: Number(settings.get('launchRpm')) || 3000, window: 200 });
    const on = () => settings.get('enable') !== false;
    if (on() && settings.get('hud') !== false) hud.start();
    settings.onChange(() => { if (on() && settings.get('hud') !== false && !hud.cr) hud.start(); });
    let stopAll = false;
    if (bg.onPanic) bg.onPanic((v) => { stopAll = !!v; });
    const s = { car, coach, hud, set, on, now: { mode: 'off' }, blink: true, testAt: -Infinity, stopAll: () => stopAll };
    setInterval(() => {
        const now = Date.now();
        s.now = coach.feed(now, car.data(), set());
        s.blink = Math.floor(now / BLINK_MS) % 2 === 0;
        // HUD TEST: 6 s of revs climbing to the shift point, so the HUD can be checked parked (it is blank at idle)
        const t = (now - s.testAt) / 4000;
        const shown = t >= 0 && t < 1.5 ? { mode: 'shift', fill: Math.min(1, t), flash: t >= 1, rpm: Math.round(1000 + Math.min(1, t) * (set().shift - 1000)), gear: 3 } : s.now;
        hud.show(!stopAll && settings.get('hud') !== false && (on() || shown !== s.now) ? shown : null, s.blink);
    }, TICK_MS);
    return s;
}

mgu.run({
    background,
    async start(ctx) {
        const { ui, settings, log } = ctx;
        const s = ctx.background || background(Object.assign({ onPanic: ctx.onPanic }, ctx));
        const bump = (key, by, lo, hi) => {
            settings.set(key, Math.max(lo, Math.min(hi, (Number(settings.get(key)) || 0) + by)), 'screen');
            return render();
        };

        let page = 0;
        const PAGES = ['Drive', 'Setup'];
        /** Drive: the HUD's card across the whole screen, so the coach works on the central display too. */
        function drawDrive(cv, top, bot) {
            const d = s.car.data(), st = s.now, k = Math.min((W - 80) / CW, (bot - top - 70) / CH);
            const x = (W - CW * k) / 2, y = top + 46;
            cv.fillRect(0, top - 18, W, bot - top + 26, '#000000');
            draw(st.mode === 'off' ? { mode: 'shift', fill: 0, rpm: d.rpm || 0, gear: st.gear } : st, s.blink, cv, x, y, k);
            U.label(cv, x, top + 22, st.mode === 'launch' ? 'Launch window ± 200 rpm' : 'Revs · lights to the shift point ' + U.thousands(s.set().shift));
            cv.text('GEAR', x + CW * k, top + 22, 14, U.C.DIM, { font: 'bold', align: 'right', spacing: 0.25 });
            const last = s.coach.log[0];
            const hs = settings.get('hud') === false ? 'HUD off in Settings' : 'HUD: ' + s.hud.state();
            cv.text((d.demo ? 'Demo data (no car) · ' : '') + hs + (last ? '   ·   last: ' + (last.kind === 'launch' ? 'launch ' : last.from + ' > ' + last.to + ' ') + U.thousands(last.rpm) + ' rpm, ' + last.grade : ''),
                W / 2, bot - 6, 16, /off/.test(hs) ? U.C.ORANGE : U.C.DIM, { align: 'center', literal: true });
        }

        async function render() {
            const t = ctx.theme();
            const cv = ctx.canvas(W, 520).clear(t.bg);
            const top = G.TOP + 18, bot = G.pageBottom(cv) - 8, lx = 24, lw = 640, rx = lx + lw + 24, rw = W - 24 - rx;
            if (page === 0) { drawDrive(cv, top, bot); G.frame(cv, t, PAGES, page, [U.BADGE]); return ui.image('MAIN_GFX', cv); }
            const set = s.set();

            U.panel(cv, lx, top, lw, bot - top);
            U.title(cv, lx, top, 'SHIFT COACH', 'LIGHTS ON THE HEAD-UP DISPLAY · M/S MODE');
            ['Lights fill up as the revs climb. All red and flashing: pull the + paddle.',
                'Standing still with the revs held, it shows the launch window instead.'].forEach((l, i) => cv.text(l, lx + 26, top + 116 + i * 26, 17, U.C.TEXT));
            const row = (y, name, key, v, step, lo, hi, unit) => {
                cv.text(name, lx + 26, y + 34, 19, U.C.CREAM);
                U.button(cv, lx + 190, y, 56, 50, '-', () => bump(key, -step, lo, hi), key + '.minus', { size: 26 });
                cv.text(U.thousands(v), lx + 330, y + 36, 28, U.C.CREAM, { font: 'bold', align: 'center', literal: true });
                U.button(cv, lx + 410, y, 56, 50, '+', () => bump(key, step, lo, hi), key + '.plus', { size: 26 });
                cv.text(unit, lx + 500, y + 34, 17, U.C.DIM);
            };
            row(top + 186, 'Shift point', 'shiftRpm', set.shift, 100, 4000, 7200, 'rpm');
            row(top + 252, 'Launch revs', 'launchRpm', set.launch, 100, 1800, 5000, 'rpm ± 200');
            cv.fillRect(lx + 26, bot - 94, lw - 52, 2, '#26292f');
            const bw = (lw - 52 - 30) / 2;
            U.button(cv, lx + 26, bot - 72, bw, 52, s.on() ? 'ON · HUD + SCREEN' : 'TURN ON', () => { settings.set('enable', true, 'screen'); return render(); }, 'on', { sel: s.on() });
            U.button(cv, lx + 26 + bw + 30, bot - 72, bw, 52, 'OFF', () => { settings.set('enable', false, 'screen'); return render(); }, 'off', { sel: !s.on() });

            U.panel(cv, rx, top, rw, bot - top);
            const d = s.car.data(), st = s.now;
            U.label(cv, rx + 30, top + 40, 'Engine');
            U.big(cv, rx + 30, top + 130, typeof d.rpm === 'number' ? U.thousands(d.rpm) : '--', 'rpm', 84);
            U.label(cv, rx + rw - 90, top + 40, 'Gear');
            cv.text(st.gear ? String(st.gear) : '-', rx + rw - 30, top + 130, 84, U.C.GOLD, { font: 'bold', align: 'right', literal: true });
            U.label(cv, rx + 30, top + 172, 'What the HUD shows now');
            cv.fillRect(rx + 30, top + 186, CW * 1.6 + 24, CH * 1.6 + 16, '#000000');
            draw(st.mode === 'off' ? { mode: 'shift', fill: 0, rpm: d.rpm || 0, gear: st.gear } : st, s.blink, cv, rx + 42, top + 192, 1.6);
            const hs = settings.get('hud') === false ? 'HUD off in Settings' : 'HUD: ' + s.hud.state();
            cv.text(d.demo ? 'Demo data (no car) · ' + hs : hs, rx + 30 + CW * 1.6 + 44, top + 214, 16, /off/.test(hs) ? U.C.ORANGE : U.C.DIM, { literal: true });
            U.button(cv, rx + 30 + CW * 1.6 + 44, top + 236, 220, 46, 'HUD TEST', () => { if (!s.hud.cr) s.hud.start(); s.testAt = Date.now(); return render(); }, 'hudtest', { size: 17 });
            cv.fillRect(rx + 30, top + 334, rw - 60, 2, '#26292f');
            U.label(cv, rx + 30, top + 362, 'Last shifts');
            const log3 = s.coach.log.slice(0, 3);
            if (!log3.length) cv.text('None yet: your shifts and launches are graded here.', rx + 30, top + 396, 18, U.C.DIM);
            log3.forEach((e, i) => {
                const y = top + 396 + i * 30, what = e.kind === 'launch' ? 'Launch at ' : e.from + ' > ' + e.to + ' at ';
                const w = cv.text(what + U.thousands(e.rpm) + ' rpm', rx + 30, y, 20, U.C.CREAM, { literal: true });
                cv.text('· ' + e.grade, rx + 40 + w, y, 20, e.good ? U.C.GREEN : U.C.GOLD, { literal: true });
            });
            G.frame(cv, t, PAGES, page, [U.BADGE]);
            await ui.image('MAIN_GFX', cv);
        }
        const go = (i) => { page = i; return render(); };
        ui.onClick('BTN_PAGE', () => go((page + 1) % PAGES.length));
        ctx.onTab((i) => go(i));
        settings.onChange(() => render());
        ctx.loop('MAIN', 10, render);
        render().catch((e) => log.warn('first render: ' + e));
    },
});
