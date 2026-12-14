'use strict';
/**
 * hud.js - the camera alert on the head-up display, drawn through Cluster renderer (robertnisipeanu/idrive-apps)
 * in its target `hud`: on iDrive 8 Ca_ComCenter_HUD, 353x203, above the HUD's speed bar. One image layer, drawn
 * here with the kit's canvas and sent only when it changes. On the HUD black is see-through and everything drawn
 * is light, so the card has no background: a camera symbol, the distance, and the camera's limit.
 *
 *   const hud = new Hud(log);  hud.start();
 *   hud.show(alert, showM)     alert from cams.js, or null to take the card off
 *   hud.state()                'connecting' | 'ready' | 'shown' | 'off: <why>'
 */
const { Canvas } = require('./kit/canvas');
const { ClusterRender } = require('./cluster_render_client');

const CW = 330, CH = 104;
const WHITE = '#ffffff', AMBER = '#ffb000', RED = '#ff2a1a', DIM = '#8a8a8a';

/** The card for an alert, as an RGBA canvas CW x CH. */
function draw(a, showM) {
    const cv = new Canvas(CW, CH).clear([0, 0, 0, 0]);
    const col = a.over ? RED : WHITE;
    // camera: body, lens, the little flash on top
    cv.roundRect(6, 26, 64, 42, 7, AMBER);
    cv.circle(38, 47, 14, [0, 0, 0, 255]);
    cv.circle(38, 47, 9, AMBER);
    cv.roundRect(16, 18, 18, 10, 3, AMBER);
    // distance, rounded to 10 m
    const m = Math.max(0, Math.round(a.dist / 10) * 10);
    const w = cv.text(String(m), 88, 66, 52, col, { font: 'bold', literal: true });
    cv.text('m', 94 + w, 66, 26, col, { font: 'bold', literal: true });
    // the camera's limit, as a road sign: red ring, the number inside (filled red while over it)
    if (a.limit) {
        cv.circle(282, 46, 40, RED);
        cv.circle(282, 46, 31, a.over ? RED : [0, 0, 0, 255]);
        cv.text(String(a.limit), 282, 59, a.limit >= 100 ? 30 : 36, WHITE, { font: 'bold', align: 'center', literal: true });
    }
    // how close: a bar that fills as the camera nears
    const f = Math.max(0, Math.min(1, 1 - a.dist / showM));
    cv.fillRect(6, 94, 228, 4, DIM);
    cv.fillRect(6, 94, 228 * f, 4, a.over ? RED : AMBER);
    return cv;
}

class Hud {
    constructor(log) {
        this.log = log; this.cr = null; this.layer = 0; this.key = ''; this.st = 'connecting'; this.size = [353, 203];
    }
    start() {
        let cr;
        try { cr = this.cr = new ClusterRender('sheyar_speedcam'); } catch (e) { this.st = 'off: ' + e.message; return; }
        cr.on('ready', () => {
            // the HUD's size from the hello ("hud:353x203,..."): the F Series HUD is 480x240
            const m = /(?:^|[ ,])hud:(\d+)x(\d+)/.exec(String(cr.targets || ''));
            if (!m && cr.targets) { this.st = 'off: this car has no HUD target'; return; }
            if (m) this.size = [+m[1], +m[2]];
            this.st = 'ready'; this.key = '';
            const x = Math.round((this.size[0] - CW) / 2);
            if (!this.layer) this.layer = cr.image({ target: 'hud', klass: 'alert', x, y: 8, w: CW, h: CH, iw: CW, ih: CH, visible: 0, yield: 0 });
            else cr.set(this.layer, { x });
            if (this.last) this.show(this.last.a, this.last.showM);
        });
        cr.on('layer', (ref, state, reason) => { if (ref === this.layer && state === 'error') { this.st = 'off: ' + reason; this.log.warn('hud: ' + reason); } });
        cr.on('quarantine', (why) => { if (why) { this.st = 'off: ' + why; this.log.warn('hud: kept off: ' + why); } });
        cr.connect();
    }
    show(a, showM) {
        this.last = a ? { a, showM } : null;
        if (!this.layer || /^off/.test(this.st)) return;
        const key = a ? [Math.round(a.dist / 10), a.limit, a.over].join() : '';
        if (key === this.key) return;
        if (!a) { this.cr.set(this.layer, { visible: 0 }); this.key = ''; this.st = 'ready'; return; }
        if (!this.key) this.cr.set(this.layer, { visible: 1 });
        this.key = key; this.st = 'shown';
        this.cr.pixels(this.layer, null, Buffer.from(draw(a, showM).d.buffer));
    }
    state() { return this.st; }
}

module.exports = { Hud, draw, CW, CH };

if (require.main === module) {
    // preview: node hud.js out-dir  -> the card as the HUD shows it (black = see-through) at 300 m, under and over
    const fs = require('fs'), path = require('path'), out = process.argv[2] || '.';
    [['hud-ok.png', { dist: 480, limit: 80, over: false }], ['hud-over.png', { dist: 190, limit: 100, over: true }]].forEach(([f, a]) => {
        const c = draw(a, 800), big = new Canvas(353, 203).clear('#000000');
        big.blit(c, Math.round((353 - CW) / 2), 8);
        fs.writeFileSync(path.join(out, f), big.png());
    });
    console.log('hud.js: previews written');
}
