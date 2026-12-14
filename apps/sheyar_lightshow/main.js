'use strict';
/**
 * Light Show by MS Performance - the car's own outside lights played as shows, for meets and videos.
 * FOR PRIVATE PROPERTY ONLY: off until switched on in Settings, only while parked, 30 s a press at most, a rest after,
 * and every flash is switched off by the car itself (lights.js). Stop all (any kit app) stops it at once.
 * The screen: the rules and the state on the left, the shows and STOP on the right.
 */
const mgu = require('./kit/mgu');
const G = require('./kit/gauges');
const { Diag } = require('./kit/diag');
const { LightControl } = require('./lights');
const { SHOWS, get, TEST } = require('./shows');
const U = require('./msp_ui');

const W = 1600;

mgu.run({
    async start(ctx) {
        const { ui, settings, log } = ctx;
        const speed = require('./kit/parked').watch(ctx, log);
        let stopAll = false;
        const enabled = () => settings.get('lightsEnable') === true;
        const allowed = () => {
            if (!enabled()) return 'switched off in Settings';
            if (stopAll) return 'Stop all is on';
            const s = speed.speed();
            return s === null ? 'no speed read yet' : s >= 2 ? 'only while parked' : null;
        };
        let lc = null, linkErr = '';
        async function control() {
            if (lc) return lc;
            try {
                const d = new Diag(ctx.signals, log);
                await d.init();
                lc = new LightControl({ diag: d, log, allowed });
                lc.on('change', () => render().catch(() => {}));
            } catch (e) { linkErr = String(e && e.message || e); log.warn('lights: ' + linkErr); }
            return lc;
        }
        const play = (show) => control().then((c) => c && c.play(show)).catch((e) => log.warn('lights: ' + e));

        function render() {
            const t = ctx.theme();
            const cv = ctx.canvas(W, 520).clear(t.bg);
            const top = G.TOP + 18, bot = G.pageBottom(cv) - 8, lx = 24, lw = 500, rx = lx + lw + 24, rw = W - 24 - rx;
            const run = lc && lc.running, why = allowed(), rest = lc ? lc.restLeft() : 0;
            const free = !why && !run && !rest;

            U.panel(cv, lx, top, lw, bot - top);
            U.title(cv, lx, top, 'LIGHT SHOW', 'PRIVATE PROPERTY ONLY');
            ['Flashing lights on a public road is illegal.', 'Only while parked. 30 s a press at most,',
                'then a short rest. Every flash is switched', 'off by the car itself.'].forEach((l, i) => cv.text(l, lx + 26, top + 118 + i * 25, 17, U.C.TEXT));
            U.button(cv, lx + 26, bot - 160, lw - 80, 56, run === TEST.name ? 'TESTING...' : 'TEST LIGHTS', free ? () => play(TEST) : null, 'test', { size: 18 });
            let st = ['Ready', U.C.GREEN];
            if (!enabled()) st = ['Switch on in Settings: Light show', U.C.DIM];
            else if (linkErr) st = ['No diagnostic link: ' + linkErr, U.C.ORANGE];
            else if (run) st = ['Playing: ' + run, U.C.GREEN];
            else if (why) st = ['Waiting: ' + why, U.C.ORANGE];
            else if (rest) st = ['Cooling down ' + Math.ceil(rest / 1000) + ' s', U.C.ORANGE];
            cv.fillRect(lx + 26, bot - 82, lw - 52, 2, '#26292f');
            U.status(cv, lx + 26, bot - 46, st[0].slice(0, 44), st[1]);
            if (lc && lc.note && !run) cv.text(lc.note.slice(0, 56), lx + 26, bot - 18, 14, /refused|did not|stopped answering/.test(lc.note) ? U.C.ORANGE : U.C.DIM, { literal: true });

            U.panel(cv, rx, top, rw, bot - top);
            const cols = 4, gap = 18, bw = (rw - 48 - (cols - 1) * gap - 16) / cols, bh = 60;
            SHOWS.forEach((s, i) => {
                const x = rx + 24 + (i % cols) * (bw + gap), y = top + 30 + Math.floor(i / cols) * (bh + 16);
                const gold = s.id === 'show';
                U.button(cv, x, y, bw, bh, s.name.toUpperCase(), free ? () => play(get(s.id)) : null, 's.' + s.id,
                    { size: 19, sel: run === s.name, fill: gold ? U.C.GOLD : null, color: gold ? '#111111' : null });
            });
            U.button(cv, rx + 24, bot - 86, rw - 48 - 18, 66, run ? 'STOP' : 'STOP (nothing playing)', run ? () => { lc.stop(); return render(); } : null, 'stop',
                { size: 24, fill: U.C.RED, color: '#ffffff' });
            G.frame(cv, t, ['Lights'], 0, [U.BADGE]);
            return ui.image('MAIN_GFX', cv);
        }

        settings.onChange((k) => { if (k === 'lightsEnable' && !enabled() && lc) lc.stop(); render().catch(() => {}); });
        if (ctx.onPanic) ctx.onPanic((on) => { stopAll = !!on; if (on && lc) lc.stop(); });
        ctx.loop('MAIN', 4, render);
        render().catch((e) => log.warn('first render: ' + e));
    },
});
