'use strict';
/**
 * Welcome Show by MS Performance - your car greets you: a light show on its outside lights and your own sound
 * when you get in after it was locked. PARKED ONLY, ENGINE OFF: off until switched on in Settings.
 *
 * In the background from the head unit's start (app.json "autostart"): welcome.js watches the car's state; when
 * someone gets in after the car was locked and left, the chosen show plays on the car's own lights (Light Show's
 * lamp control: qm_lights.js and the kit files beside it, MIT) for at most 10 s, and the chosen sound plays
 * inside (sounds.js, or BMW's own chime). Once in 15 minutes at most; starting the car stops it at once, and the
 * lights only run while the car stands (under 1 km/h). Stop all (any kit app) stops it too.
 * The screen: Welcome (the show, on / off, Play now) and Sounds (add from the phone by QR code, pick, delete).
 */
const fs = require('fs');
const path = require('path');
const mgu = require('./kit/mgu');
const G = require('./kit/gauges');
const { watchCondition } = require('./kit/condition');
const { encode } = require('./kit/qr');
const QMLights = require('./qm_lights');
const P = require('./presets');
const { F } = require('./strobe');
const { Trigger } = require('./welcome');
const { Sounds } = require('./sounds');
const U = require('./msp_ui');

const W = 1600, SHOW_MS = 10000;
const PAGES = ['Welcome', 'Sounds', 'Check'];
let VERSION = '?';
try { VERSION = require('./app.json').version; } catch (e) { /* not next to main.js */ }
const CATALOG = '/etc/oap/someip/someip-interfaces.json';
const STATES = { 1: 'Parked, locked', 2: 'Parked, locked', 3: 'Parked, locked', 5: 'Someone in the car', 7: 'Ignition on', 8: 'Starting', 10: 'Engine running', 12: 'Switching off' };
const GONG = 'de.bmw.infotainment.gp.gongplayer.IGPCommand';
// the shows: a kit light-music sequence (presets.js) by name, or one of Light Show's own
const SHOWS = [['sweep', 'WELCOME SWEEP', 'Welcome'], ['wave', 'WAVE', 'Wave'], ['pulse', 'PULSE', 'Pulse'],
    ['turn', 'IN TURN', 'Left right'], ['hazard', 'SLOW HAZARD', 'Hazard style'], ['show', 'LIGHT SHOW', null]];

function background(bg) {
    const { settings, log, signals, dataDir } = bg;
    const stateFile = path.join(dataDir, 'welcome.json');
    let st = {};
    try { st = JSON.parse(fs.readFileSync(stateFile, 'utf8')) || {}; } catch (e) { /* first run */ }
    const keep = () => { try { fs.writeFileSync(stateFile, JSON.stringify(st)); } catch (e) { log.warn('save: ' + e.message); } };

    const speed = require('./kit/parked').watch(bg, log);
    let cond = null, stopAll = false;
    const lights = new QMLights.Lights({ signals, log, settings,
        stopped: () => stopAll || (cond !== null && cond >= 8),
        parked: () => { const v = speed.speed(); return v === null ? null : v < 1; } });
    const sounds = new Sounds(dataDir, log);
    let gong = null, handle = 90, timer = null;
    signals.proxy(GONG, '1').then((p) => { gong = p; }).catch((e) => log.warn('gong: ' + (e && e.message || e)));

    const s = { lights, sounds, settings, last: st.lastAt || 0, note: '', cond: () => cond, stopAll: () => stopAll };
    s.soundId = () => st.sound || 'chime';
    s.pickSound = (id) => { st.sound = id; keep(); };
    s.volume = () => (Number(settings.get('volume')) || 60) / 100;

    s.chime = () => {
        if (!gong || typeof signals.call !== 'function') return Promise.resolve(false);
        handle = (handle + 1) & 255;
        // BMW's own gong (Speed Cameras' identifier 208)
        return Promise.resolve(signals.call(gong, 'requestGong', { handle, location: 0, identifier: 208, duration: 0, type: 16, distance: 0, angle: 0 }, 2500))
            .then((r) => { s.chimeNote = 'sent, the car answered ' + JSON.stringify(r === undefined ? null : r).slice(0, 80); return true; },
                (e) => { s.chimeNote = 'error: ' + (e && e.message || e); log.warn('gong: ' + s.chimeNote); return false; });
    };
    s.chimeNote = '';
    // the car report on the phone page: everything needed to find out why a seat, chime or player does not work
    sounds.report = () => {
        let db = {};
        try { db = JSON.parse(fs.readFileSync(CATALOG, 'utf8')); } catch (e) { db = { error: e.message }; }
        const all = db.interfaces || {}, pick = {};
        Object.keys(all).forEach((n) => { if (/seat|sitz|gongplayer/i.test(n)) pick[n] = all[n]; });
        const types = {};
        // the types the picked interfaces name (structs, enums), one level deep
        JSON.stringify(pick).replace(/"([A-Za-z0-9_.]+)"/g, (m, t) => {
            Object.keys(db).forEach((k) => { const d = db[k]; if (k !== 'interfaces' && d && typeof d === 'object' && d[t] !== undefined) types[k + ':' + t] = d[t]; });
            return m;
        });
        let missing = null;
        try { missing = JSON.parse(fs.readFileSync(path.join(__dirname, 'kit', 'missing-interfaces.json'), 'utf8')); } catch (e) { /* none */ }
        return JSON.stringify({
            app: 'msp_welcome ' + VERSION, at: new Date().toISOString(),
            carState: cond, events: (s.events || []).slice(0, 10), chime: s.chimeNote || 'not tried yet', gongProxy: !!gong,
            player: sounds.player || 'not tried yet', sounds: sounds.list.map((e) => e.name), missing,
            catalogKeys: Object.keys(db), seatAndGong: pick, types,
        }, null, 1);
    };
    // your sound; BMW's chime when it is the chime, or when no player on the head unit could play yours
    s.playSound = () => {
        const id = s.soundId();
        if (id === 'chime' || !sounds.get(id)) return s.chime();
        return sounds.play(id, s.volume()).then((ok) => ok || s.chime());
    };
    s.stop = () => { clearTimeout(timer); lights.stop(); sounds.stop(); };
    s.playShow = async () => {
        const key = settings.get('show') || 'sweep', def = SHOWS.find((x) => x[0] === key) || SHOWS[0];
        await lights.ensure();
        const L = lights.lamps, why = lights.gate();
        if (why || !L || !L.kind) { s.note = 'Lights: ' + (why || lights.err || 'no lamp control found'); return; }
        const preset = def[2] && P.DEFAULTS.find((p) => p.name === def[2]);
        if (preset && L.kind === 'fn') {
            const loops = Math.max(1, Math.round(SHOW_MS / (P.BEATS * preset.beatMs)));
            L.play(P.expand(preset.beats, !!F.hazard), { beatMs: preset.beatMs, loops }).catch((e) => log.warn('show: ' + e));
        } else lights.show();     // Light show, or a car without the body controller's light functions
        clearTimeout(timer);
        timer = setTimeout(() => lights.stop(), SHOW_MS);
        s.note = 'Playing: ' + def[1];
    };
    s.welcome = (why) => {
        const h = new Date().getHours();
        if (settings.get('onlyNight') === true && h >= 6 && h < 18) { s.note = 'Not played: only at night'; return; }
        log.info('welcome (' + why + ')');
        s.last = st.lastAt = Date.now(); keep();
        s.playShow().catch((e) => log.warn('show: ' + e));
        if (settings.get('sound') !== false) s.playSound().then((ok) => { if (!ok) s.note = 'Sound: ' + (sounds.player || 'not played'); });
    };

    const trig = new Trigger({ lastAt: st.lastAt });
    s.events = [];      // the car's last states, for the Check page: [time, state]
    watchCondition(signals, log, (n) => {
        cond = n;
        s.events.unshift([Date.now(), n]); s.events.length = Math.min(s.events.length, 6);
        const a = trig.feed(Date.now(), n);
        if (a === 'stop' || a === 'start') s.stop();
        if (a === 'play' && lights.enabled() && !stopAll) s.welcome('car state ' + n);
        if (a === 'start' && lights.enabled() && !stopAll && settings.get('sound') !== false) {
            log.info('welcome sound (car started)');
            s.last = st.lastAt = Date.now(); keep();
            s.playSound().then((ok) => { s.note = ok ? 'Welcome sound played at the start' : 'Sound: ' + (sounds.player || 'not played'); });
        }
    });
    if (bg.onPanic) bg.onPanic((on) => { stopAll = !!on; if (on) s.stop(); });
    return s;
}

mgu.run({
    background,
    async start(ctx) {
        const { ui, settings, log } = ctx;
        const s = ctx.background || background(Object.assign({ onPanic: ctx.onPanic }, ctx));
        let page = settings.get('page') === 'sounds' ? 1 : 0;
        const re = () => render();

        function drawWelcome(cv, top, bot) {
            const lx = 24, lw = 560, rx = lx + lw + 24, rw = W - 24 - rx, L = s.lights;
            U.panel(cv, lx, top, lw, bot - top);
            U.title(cv, lx, top, 'WELCOME SHOW', 'PARKED ONLY · ENGINE OFF');
            ['Get in after the car was locked and the outside', 'lights play your show while your sound plays', 'inside. At most 10 s, once every 15 minutes.',
                'Starting the car stops it at once.'].forEach((l, i) => cv.text(l, lx + 26, top + 116 + i * 25, 17, U.C.TEXT));
            const why = L.gate(), on = L.enabled();
            const state = !on ? ['Off: switch it on below', U.C.DIM] : s.stopAll() ? ['Stop all is on', U.C.ORANGE]
                : L.running ? ['Playing now', U.C.GREEN] : s.note ? [s.note, /^Playing/.test(s.note) ? U.C.GREEN : U.C.ORANGE]
                    : ['Ready: plays the next time you get in', U.C.GREEN];
            U.status(cv, lx + 26, top + 248, state[0].slice(0, 46), state[1]);
            if (s.last) cv.text('Last played ' + new Date(s.last).toLocaleString(), lx + 26, top + 276, 14, U.C.DIM, { literal: true });
            cv.fillRect(lx + 26, bot - 94, lw - 52, 2, '#26292f');
            const bw = (lw - 52 - 30) / 2;
            U.button(cv, lx + 26, bot - 72, bw, 52, on ? 'WELCOME SHOW ON' : 'TURN ON', () => { settings.set('lightsEnable', !on, 'screen'); return re(); }, 'on', { sel: on, size: 18 });
            U.button(cv, lx + 26 + bw + 30, bot - 72, bw, 52, L.running ? 'STOP' : 'PLAY NOW (TEST)', on && !why ? () => {
                if (L.running) s.stop(); else { s.playShow().catch((e) => log.warn(e)); s.playSound(); }
                return re();
            } : null, 'test', { size: 18 });

            U.panel(cv, rx, top, rw, bot - top);
            U.label(cv, rx + 30, top + 40, 'Light show when you get in');
            const sel = settings.get('show') || 'sweep', gw = (rw - 60 - 2 * 24) / 3;
            SHOWS.forEach(([k, name], i) => {
                const x = rx + 30 + (i % 3) * (gw + 24), y = top + 58 + Math.floor(i / 3) * 78;
                U.button(cv, x, y, gw, 64, name + (k === 'show' ? ' · 15 S' : ''), () => { settings.set('show', k, 'screen'); return re(); }, 'show.' + k, { sel: k === sel, size: 19 });
            });
            if (L.lamps && L.lamps.kind && L.lamps.kind !== 'fn') cv.text('This car plays every show as the Light show (no body controller light functions)', rx + 30, top + 236, 14, U.C.DIM);
            cv.fillRect(rx + 30, top + 252, rw - 60, 2, '#26292f');
            const cur = s.soundId() === 'chime' ? 'BMW chime (built in)' : (s.sounds.get(s.soundId()) || { name: 'BMW chime' }).name;
            [['Sound', settings.get('sound') === false ? 'Off' : cur], ['Volume', Math.round(s.volume() * 100) + ' %'],
                ['Plays when', 'You get in'], ['Only at night', settings.get('onlyNight') === true ? 'On' : 'Off']].forEach(([k, v], i) => {
                const x = rx + 30 + [0, 330, 480, 690][i];
                U.label(cv, x, top + 290, k);
                cv.text(v, x, top + 322, 20, U.C.CREAM, { font: 'bold', literal: true });
            });
            cv.text('Change these on the Sounds page and in Settings', rx + 30, top + 362, 14, U.C.DIM);
        }

        function drawSounds(cv, top, bot) {
            const lx = 24, lw = 560, rx = lx + lw + 24, rw = W - 24 - rx, S = s.sounds;
            S.serve(true);              // the phone page, while this page is used (it closes itself 10 min after)
            U.panel(cv, lx, top, lw, bot - top);
            U.title(cv, lx, top, 'ADD A SOUND', 'FROM YOUR PHONE');
            const url = S.url(), q = 180;
            if (url && S.serving()) {
                const code = encode(Buffer.from(url), { version: 4, ecl: 'M' }), m = q / (code.size + 2);
                cv.fillRect(lx + 26, top + 100, q, q, '#ffffff');
                for (let y = 0; y < code.size; y++) for (let x = 0; x < code.size; x++) if (code.get(x, y)) cv.fillRect(lx + 26 + (x + 1) * m, top + 100 + (y + 1) * m, m + 0.3, m + 0.3, '#000000');
            } else {
                cv.fillRect(lx + 26, top + 100, q, q, U.C.TILE);
                cv.text(url ? 'Not ready' : 'No network', lx + 26 + q / 2, top + 196, 16, U.C.DIM, { align: 'center' });
            }
            ['1. Scan this with your phone\'s camera.', '2. Pick a sound or song on your phone.', '3. Cut the part you want (10 s at most).', '4. Tap Send. It shows up here.']
                .forEach((l, i) => cv.text(l, lx + 230, top + 124 + i * 28, 17, U.C.TEXT));
            const note = S.note || (url ? 'Waiting for your phone...' : 'Put the car on your phone\'s hotspot (the Store\'s internet) first');
            U.status(cv, lx + 26, bot - 64, note.slice(0, 48), url ? (/fail|could not|first/i.test(note) ? U.C.ORANGE : U.C.GREEN) : U.C.ORANGE);
            cv.text(url ? 'Phone on its hotspot for the car · ' + url.replace(/\?k=.*/, '') : 'Or paste a link to a sound file on the phone page', lx + 26, bot - 30, 14, U.C.DIM, { literal: true });

            U.panel(cv, rx, top, rw, bot - top);
            U.label(cv, rx + 30, top + 40, 'My sounds · tap one to make it the welcome sound');
            const rows = [{ id: 'chime', name: 'BMW chime (built in)', secs: null }].concat(S.list).slice(0, 6), cur = s.soundId();
            rows.forEach((e, i) => {
                const y = top + 56 + i * 52, on = e.id === cur;
                cv.fillRect(rx + 30, y, rw - 60, 46, on ? '#3a2a08' : i % 2 ? '#191b1f' : U.C.TILE);
                if (typeof cv.target === 'function') cv.target(rx + 30, y, rw - 260, 46, () => { s.pickSound(e.id); return re(); }, 'pick.' + e.id, 0);
                if (on) cv.circle(rx + 52, y + 24, 6, U.C.GOLD);
                cv.text(e.name, rx + (on ? 68 : 46), y + 31, 20, on ? U.C.GOLD : U.C.CREAM, { literal: true });
                if (e.secs) cv.text(e.secs.toFixed(1) + ' s', rx + rw - 250, y + 31, 18, U.C.DIM, { align: 'right', literal: true });
                U.button(cv, rx + rw - 230, y + 6, 90, 34, 'PLAY', () => { if (e.id === 'chime') { const k = s.soundId(); s.pickSound('chime'); s.playSound(); s.pickSound(k); } else S.play(e.id, s.volume()).then((ok) => { S.note = ok ? 'Played with ' + S.player : 'Not played: ' + (S.player || 'no player on the car'); re(); }); return re(); }, 'play.' + e.id, { size: 15 });
                if (e.id !== 'chime') U.button(cv, rx + rw - 126, y + 6, 76, 34, 'DELETE', () => { S.remove(e.id); if (cur === e.id) s.pickSound('chime'); return re(); }, 'del.' + e.id, { size: 13 });
            });
            cv.text((S.list.length) + ' of 20 sounds · ' + (S.player ? 'player: ' + S.player : 'player: found at the first play'), rx + 30, bot - 30, 14, /no sound/.test(S.player) ? U.C.ORANGE : U.C.DIM, { literal: true });
        }

        /**
         * The seat test (read only): which seat interfaces this car's head unit offers apps, from its own interface
         * list. Nothing is sent to the car: it only reads a file on the head unit.
         */
        let seat = null;
        function findSeat() {
            try {
                const db = JSON.parse(fs.readFileSync(CATALOG, 'utf8')), have = db.interfaces || {};
                const out = [];
                Object.keys(have).forEach((name) => {
                    const i = have[name] || {}, parts = [];
                    ['fields', 'attributes', 'methods', 'events', 'broadcasts'].forEach((k) => { if (i[k] && typeof i[k] === 'object') parts.push.apply(parts, Object.keys(i[k])); });
                    const hit = parts.filter((p) => /seat|sitz|memory|lumbar|massage/i.test(p));
                    if (/seat|sitz|memory|comfort/i.test(name) || hit.length) out.push(name.replace(/^de\.bmw\./, '') + ': ' + (hit.length ? hit.slice(0, 6).join(', ') : parts.slice(0, 5).join(', ')));
                });
                seat = out.length ? out : ['No seat interface in this car\'s list (' + Object.keys(have).length + ' interfaces looked at)'];
            } catch (e) { seat = ['Could not read the interface list: ' + e.message]; }
            log.info('seat test: ' + seat.join(' | '));
            return render();
        }

        function drawCheck(cv, top, bot) {
            const lx = 24, lw = 700, rx = lx + lw + 24, rw = W - 24 - rx;
            U.panel(cv, lx, top, lw, bot - top);
            U.title(cv, lx, top, 'WHAT THE APP SEES', 'PHOTOGRAPH THIS PAGE AND SEND IT');
            const ev = s.events || [], c = s.cond();
            cv.text('Car state: ' + (c ? (STATES[c] || 'state ' + c) : 'nothing received yet'), lx + 26, top + 118, 20, c ? U.C.CREAM : U.C.ORANGE, { font: 'bold', literal: true });
            ev.slice(0, 5).forEach(([t, n], i) => cv.text(new Date(t).toLocaleTimeString() + '  ' + (STATES[n] || 'state ' + n), lx + 26, top + 148 + i * 22, 15, U.C.DIM, { literal: true }));
            let missing = [];
            try { missing = Object.keys(JSON.parse(fs.readFileSync(path.join(__dirname, 'kit', 'missing-interfaces.json'), 'utf8'))); } catch (e) { /* none */ }
            const L = s.lights;
            [['Lights', !L.enabled() ? 'Welcome show is off' : L.lamps && L.lamps.kind ? 'lamp control found (' + (L.lamps.kindName || L.lamps.kind) + ')' : L.err || 'found at the first show'],
                ['Sound player', s.sounds.player || 'found at the first PLAY'],
                ['Missing in this car', missing.length ? missing.map((m) => m.split('.').pop()).join(', ') : 'nothing']].forEach(([k, v], i) => {
                U.label(cv, lx + 26, top + 286 + i * 44, k);
                cv.text(String(v).slice(0, 70), lx + 26, top + 306 + i * 44, 16, U.C.CREAM, { literal: true });
            });

            U.panel(cv, rx, top, rw, bot - top);
            U.title(cv, rx, top, 'SEAT TEST', 'READ ONLY · NOTHING MOVES');
            cv.text('Looks up which seat controls your car lets apps use.', rx + 26, top + 112, 17, U.C.TEXT);
            U.button(cv, rx + 26, top + 130, 300, 50, seat ? 'LOOK AGAIN' : 'FIND SEAT CONTROLS', () => findSeat(), 'seat', { size: 18 });
            (seat || []).slice(0, 8).forEach((l, i) => cv.text(l.slice(0, 78), rx + 26, top + 214 + i * 24, 15, U.C.CREAM, { literal: true }));
            if (seat) cv.text('Full details: Sounds page, scan the code, then CAR REPORT', rx + 26, top + 214 + 8 * 24 + 6, 15, U.C.GOLD, { literal: true });
        }

        async function render() {
            const t = ctx.theme();
            const cv = ctx.canvas(W, 520).clear(t.bg);
            const top = G.TOP + 18, bot = G.pageBottom(cv) - 8;
            if (page === 1) drawSounds(cv, top, bot); else { s.sounds.serve(false); if (page === 2) drawCheck(cv, top, bot); else drawWelcome(cv, top, bot); }
            G.frame(cv, t, PAGES, page, [U.BADGE]);
            await ui.image('MAIN_GFX', cv);
        }
        const go = (i) => { page = i; return render(); };
        ui.onClick('BTN_PAGE', () => go((page + 1) % PAGES.length));
        ctx.onTab((i) => go(i));
        settings.onChange((k) => { if (k === 'lightsEnable' && settings.get(k) !== true) s.stop(); render(); });
        ctx.loop('MAIN', 4, render);
        render().catch((e) => log.warn('first render: ' + e));
    },
});
