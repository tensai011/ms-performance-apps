'use strict';
/**
 * Light Show - the car's own outside lights flashed for meets and videos (Police, Strobe, In turn, Slow hazard,
 * Light show, Aeroplane, Stealth) and Light Music (your own 16-step shows played to a tempo). By MS Performance.
 * FOR PRIVATE PROPERTY ONLY: off until switched on in Settings, and only while parked.
 *
 * A standalone app made from the LIGHTS and LIGHT MUSIC tabs of Queensland Motorsport (qm-apps, MIT). These files
 * are copied unchanged from apps/qm_motorsport: qm_lights.js, qm_music.js, qm_guard.js (QM), strobe.js, lamps.js,
 * presets.js (MGU App Kit, MIT; sequences from Exterior Lights by Paget96 and Light Show by NamelsMissing, MIT).
 * This file is only the shell QM's main.js gave them: two pages, the parked check and Stop all.
 */
const mgu = require('./kit/mgu');
const G = require('./kit/gauges');
const QMLights = require('./qm_lights');
const QMMusic = require('./qm_music');

const W = 1600, H = 520;
const PAGES = ['Lights', 'Light music'];

mgu.run({
    async start(ctx) {
        const { ui, settings, log } = ctx;
        // speed from Vehicle2.statusCarSpeed2; null (no speed read yet, or a bench) keeps every show off
        const speed = require('./kit/parked').watch(ctx, log);
        let stopAllOn = !!(ctx.panic && ctx.panic.on);
        const lights = new QMLights.Lights({ signals: ctx.signals, log, settings,
            stopped: () => stopAllOn,
            parked: () => { const s = speed.speed(); return s === null ? null : s < 1; } });     // (as QM: under 1 km/h)
        const music = new QMMusic.Music({ lights, log, dataDir: ctx.dataDir });
        let page = settings.get('page') === 'music' ? 1 : 0;

        async function render() {
            const t = ctx.theme();
            const cv = ctx.canvas(W, H).clear(t.bg);
            if (lights.enabled() && !(lights.lamps && lights.lamps.kind) && !lights.finding) lights.ensure();
            const lay = { bottom: G.pageBottom(cv) };
            if (page === 1) QMMusic.drawMusic(cv, t, G, music, lay); else QMLights.drawLights(cv, t, G, lights, lay);
            G.frame(cv, t, PAGES, page, [{ text: 'MS Performance', color: '#f4f0e6' }]);
            await ui.image('MAIN_GFX', cv);
        }
        const go = (i) => { page = i; return render(); };
        ui.onClick('BTN_PAGE', () => go((page + 1) % PAGES.length));
        ctx.onTab((i) => go(i));
        settings.onChange((k) => { if (k === 'lightsEnable' && settings.get(k) !== true) lights.stop(); });

        // Stop all (the kit's panic.js, pressed in any kit app): the show stops and nothing more is sent until resumed
        if (ctx.onPanic) ctx.onPanic((on, by) => {
            stopAllOn = !!on;
            if (on) { log.warn('stop all (from ' + by + '): light show stopped'); lights.stop(); }
        });

        ctx.loop('MAIN', 10, render, { gpuFps: 30 });
        render().catch((e) => log.warn('first render: ' + e));
    },
});
