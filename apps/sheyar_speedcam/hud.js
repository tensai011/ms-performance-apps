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

/**
 * The card for an alert: into a new RGBA canvas CW x CH (the HUD), or into cv at (ox, oy) scaled k (the screen,
 * whose canvas on the car is a recorder with no image drawing).
 */
function draw(a, showM, into, ox, oy, k) {
    const cv = into || new Canvas(CW, CH).clear([0, 0, 0, 0]);
    ox = ox || 0; oy = oy || 0; k = k || 1;
    const X = (x) => ox + x * k, Y = (y) => oy + y * k;
    const rr = (x, y, w, h, r, c) => cv.roundRect(X(x), Y(y), w * k, h * k, r * k, c);
    const ci = (x, y, r, c) => cv.circle(X(x), Y(y), r * k, c);
    const tx = (str, x, y, z, c, o) => cv.text(str, X(x), Y(y), z * k, c, Object.assign({ font: 'bold', literal: true }, o)) / k;
    const col = a.over ? RED : WHITE;
    // camera: body, lens, the little flash on top
    rr(6, 26, 64, 42, 7, AMBER);
    ci(38, 47, 14, [0, 0, 0, 255]);
    ci(38, 47, 9, AMBER);
    rr(16, 18, 18, 10, 3, AMBER);
    // distance, rounded to 10 m
    const m = Math.max(0, Math.round(a.dist / 10) * 10);
    const w = tx(String(m), 88, 66, 52, col);
    tx('m', 94 + w, 66, 26, col);
    // the camera's limit, as a road sign: red ring, the number inside (filled red while over it)
    if (a.limit) {
        ci(282, 46, 40, RED);
        ci(282, 46, 31, a.over ? RED : [0, 0, 0, 255]);
        tx(String(a.limit), 282, 59, a.limit >= 100 ? 30 : 36, WHITE, { align: 'center' });
    }
    // how close: a bar that fills as the camera nears
    const f = Math.max(0, Math.min(1, 1 - a.dist / showM));
    cv.fillRect(X(6), Y(94), 228 * k, 4 * k, DIM);
    cv.fillRect(X(6), Y(94), 228 * f * k, 4 * k, a.over ? RED : AMBER);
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
