'use strict';
/**
 * hud.js - the Shift Coach's lights on the head-up display, through Cluster renderer (robertnisipeanu/idrive-apps,
 * the same way Speed Cameras draws): one image layer in target `hud`, under where Speed Cameras puts its card, sent
 * only when it changes. On the HUD black is see-through.
 *
 *   const hud = new Hud(log); hud.start(); hud.show(state)   state from coach.js feed(), mode 'off' hides it
 *   draw(state, blink) -> the card as an RGBA canvas CW x CH (also for the app's screen)
 */
const { Canvas } = require('./kit/canvas');
const { ClusterRender } = require('./cluster_render_client');

const CW = 330, CH = 84, N = 10;
const GREEN = '#2fd16a', YELLOW = '#ffc400', RED = '#ff2d2d', WHITE = '#ffffff', OFF = '#262626';
const fmt = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** The colour of light i (0..N-1) for a state, or null (dark). */
function light(s, i, blink) {
    if (s.mode === 'launch') {
        const lit = i < Math.round(s.fill * N);
        return !lit ? null : s.inWindow ? GREEN : YELLOW;
    }
    if (s.flash) return blink ? RED : null;
    if (i >= Math.round(s.fill * N)) return null;
    return i < 4 ? GREEN : i < 7 ? YELLOW : RED;
}

/** The card; into cv at (ox, oy) scaled by k when given (the app's screen), else a new RGBA canvas CW x CH. */
function draw(s, blink, cv, ox, oy, k) {
    if (!cv) { cv = new Canvas(CW, CH).clear([0, 0, 0, 0]); ox = 0; oy = 0; k = 1; }
    const gap = 6, lw = (CW - gap * (N - 1)) / N;
    for (let i = 0; i < N; i++) cv.roundRect(ox + i * (lw + gap) * k, oy + 4 * k, lw * k, 22 * k, 4 * k, light(s, i, blink) || OFF);
    const y = oy + 74 * k, z = 34 * k, R = ox + CW * k, b = { font: 'bold', literal: true }, r = { font: 'bold', align: 'right', literal: true };
    if (s.mode === 'launch') {
        cv.text('LAUNCH', ox, y, z, s.inWindow ? GREEN : YELLOW, b);
        cv.text(fmt(s.rpm), R, y, z, WHITE, r);
    } else if (s.flash) {
        cv.text('SHIFT', ox, y, z, RED, b);
        if (s.gear) cv.text(s.gear + ' > ' + (s.gear + 1), R, y, z, YELLOW, r);
    } else {
        cv.text(fmt(s.rpm), ox, y, z, WHITE, b);
        if (s.gear) cv.text(String(s.gear), R, y, z, YELLOW, r);
    }
    return cv;
}

class Hud {
    constructor(log) { this.log = log; this.cr = null; this.layer = 0; this.key = ''; this.st = 'connecting'; }
    start() {
        let cr;
        try { cr = this.cr = new ClusterRender('msp_shiftcoach'); } catch (e) { this.st = 'off: ' + e.message; return; }
        cr.on('ready', () => {
            const m = /(?:^|[ ,])hud:(\d+)x(\d+)/.exec(String(cr.targets || ''));
            if (!m && cr.targets) { this.st = 'off: this car has no HUD target'; return; }
            const size = m ? [+m[1], +m[2]] : [353, 203];
            this.st = 'ready'; this.key = '';
            // under Speed Cameras' card (y 8, 104 high), so both can show
            const x = Math.round((size[0] - CW) / 2), y = Math.max(0, Math.min(116, size[1] - CH));
            if (!this.layer) this.layer = cr.image({ target: 'hud', klass: 'shift', x, y, w: CW, h: CH, iw: CW, ih: CH, visible: 0, yield: 0 });
            else cr.set(this.layer, { x, y });
        });
        cr.on('layer', (ref, state, reason) => { if (ref === this.layer && state === 'error') { this.st = 'off: ' + reason; this.log.warn('hud: ' + reason); } });
        cr.on('quarantine', (why) => { if (why) { this.st = 'off: ' + why; this.log.warn('hud: kept off: ' + why); } });
        cr.connect();
    }
    show(s, blink) {
        if (!this.layer || /^off/.test(this.st)) return;
        const on = s && s.mode !== 'off';
        const key = on ? [s.mode, Math.round(s.fill * N), s.inWindow, s.flash && blink, Math.round(s.rpm / 50), s.gear].join() : '';
        if (key === this.key) return;
        if (!on) { this.cr.set(this.layer, { visible: 0 }); this.key = ''; this.st = 'ready'; return; }
        if (!this.key) this.cr.set(this.layer, { visible: 1 });
        this.key = key; this.st = 'shown';
        this.cr.pixels(this.layer, null, Buffer.from(draw(s, blink).d.buffer));
    }
    state() { return this.st; }
}

module.exports = { Hud, draw, CW, CH };

if (require.main === module) {
    // preview: node hud.js out-dir -> the three states on black, as the HUD shows them
    const fs = require('fs'), path = require('path'), out = process.argv[2] || '.';
    [['hud-launch.png', { mode: 'launch', fill: 1, inWindow: true, rpm: 3050, gear: 1 }],
        ['hud-climb.png', { mode: 'shift', fill: 0.7, rpm: 5980, gear: 3 }],
        ['hud-shift.png', { mode: 'shift', fill: 1, flash: true, rpm: 6520, gear: 3 }]].forEach(([f, s]) => {
        const big = new Canvas(353, 203).clear('#000000');
        big.blit(draw(s, true), 11, 116);
        fs.writeFileSync(path.join(out, f), big.png());
    });
    console.log('hud.js: previews written');
}
