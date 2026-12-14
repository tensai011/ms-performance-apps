'use strict';
/**
 * sounds.js - the Welcome Show's own sounds: kept on the head unit, added from a phone, played in the car.
 *
 *   const s = new Sounds(dataDir, log);
 *   s.list -> [{ id, name, file, secs }]          s.remove(id)        s.play(id, volume)   s.stop()
 *   s.serve(true | false)  the phone page on port 8470 (the one port the car lets a phone reach) (10 minutes, then it closes itself); s.url(), s.code, s.note
 *   s.player              the program that played the last sound, or why none could ('' before the first)
 *
 * From the phone (same Wi-Fi as the car: the phone's hotspot the car is on for the MGU Store's internet): the page
 * cuts the chosen part of a song (up to 10 s) in the phone's browser and sends it as a WAV, or sends a link the car
 * downloads itself. Every request needs the code shown on the car's screen (in the QR code), so nobody else on the
 * network can add sounds. At most 20 sounds, 3 MB an upload, 6 MB a download.
 *
 * Playing: the head unit has no documented way for an app to play a file, so the first of these programs found
 * on it plays it (gst-play-1.0, gst-launch-1.0, paplay, aplay) and the screen says which worked; at most 10 s.
 * shortcut: no player found means no sound (the screen says so): the car test shows which one the MGU has.
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const os = require('os');
const { spawn } = require('child_process');
const { URL } = require('url');      // (the head unit's Node 8 has no global URL)

// 8470: the car's firewall lets only the phone (the hotspot's router) in, on this port alone (mgu-uplink); the
// MGU Store's Phone access uses it too, so that must be off while a sound is added
const PORT = 8470, MAX = 20, UP_MAX = 3 * 1024 * 1024, DL_MAX = 6 * 1024 * 1024, PLAY_MS = 10000, SERVE_MS = 10 * 60000;
const LEASE = '/run/mgu-uplink/lease.json', CAR_WIFI = '172.16.222.97';
const BIN = ['/usr/bin', '/bin', '/usr/local/bin', '/usr/sbin'];
const PLAYERS = [
    ['gst-play-1.0', (f, v) => ['--no-interactive', '--volume=' + v, f]],
    ['gst-launch-1.0', (f, v) => ['-q', 'playbin', 'uri=file://' + f, 'volume=' + v]],
    ['paplay', (f, v) => ['--volume=' + Math.round(v * 65536), f]],
    ['aplay', (f) => ['-q', f]],
];
const which = (b) => { for (const d of BIN) { const p = path.join(d, b); if (fs.existsSync(p)) return p; } return null; };
const EXT = { 'audio/wav': '.wav', 'audio/x-wav': '.wav', 'audio/wave': '.wav', 'audio/mpeg': '.mp3', 'audio/mp3': '.mp3', 'audio/mp4': '.m4a', 'audio/x-m4a': '.m4a', 'audio/aac': '.aac', 'audio/ogg': '.ogg' };

/** Seconds of a WAV file's audio, from its header; null when it isn't one. */
function wavSecs(buf) {
    if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') return null;
    let p = 12, rate = 0;
    while (p + 8 <= buf.length) {
        const id = buf.toString('ascii', p, p + 4), len = buf.readUInt32LE(p + 4);
        if (id === 'fmt ') rate = buf.readUInt32LE(p + 16);
        if (id === 'data') return rate ? Math.min(len, buf.length - p - 8) / rate : null;
        p += 8 + len + (len & 1);
    }
    return null;
}
/** A name for the list: printable, at most 30 characters. */
const cleanName = (n) => String(n || '').replace(/[\u0000-\u001f<>"\\/]/g, '').trim().slice(0, 30) || 'My sound';

class Sounds {
    constructor(dataDir, log) {
        this.dir = path.join(dataDir, 'sounds'); this.index = path.join(this.dir, 'sounds.json'); this.log = log;
        try { fs.mkdirSync(this.dir); } catch (e) { /* there */ }
        try { this.list = JSON.parse(fs.readFileSync(this.index, 'utf8')).filter((x) => x && x.id && fs.existsSync(path.join(this.dir, x.file))); } catch (e) { this.list = []; }
        this.server = null; this.code = ''; this.note = ''; this.player = ''; this.proc = null; this.until = 0;
    }
    _save() { try { fs.writeFileSync(this.index, JSON.stringify(this.list)); } catch (e) { this.log.warn('sounds: ' + e.message); } }
    get(id) { return this.list.find((x) => x.id === id) || null; }

    add(name, buf, ext) {
        if (this.list.length >= MAX) throw new Error('20 sounds already: delete one first');
        const id = Date.now().toString(36), file = id + (ext || '.wav');
        fs.writeFileSync(path.join(this.dir, file), buf);
        const e = { id, name: cleanName(name), file, secs: wavSecs(buf) };
        this.list.push(e); this._save();
        this.note = 'Added: ' + e.name;
        this.log.info('sounds: added ' + file + ' (' + buf.length + ' bytes)');
        return e;
    }
    remove(id) {
        const e = this.get(id);
        if (!e) return;
        try { fs.unlinkSync(path.join(this.dir, e.file)); } catch (x) { /* gone */ }
        this.list = this.list.filter((x) => x !== e); this._save();
    }

    /** Plays a sound (at most 10 s); resolves true when a player took it. volume 0..1. */
    play(id, volume) {
        this.stop();
        const e = this.get(id);
        if (!e) return Promise.resolve(false);
        const f = path.join(this.dir, e.file), v = Math.max(0, Math.min(1, volume));
        const tryAt = (i) => new Promise((res) => {
            if (i >= PLAYERS.length) { this.player = 'no sound player on this head unit'; return res(false); }
            const [bin, args] = PLAYERS[i], exe = which(bin);
            if (!exe || (bin === 'aplay' && !/\.wav$/.test(f))) return res(tryAt(i + 1));
            let p, done = false;
            const next = (why) => { if (done) return; done = true; this.log.info('sounds: ' + bin + ': ' + why); res(tryAt(i + 1)); };
            try { p = spawn(exe, args(f, v), { stdio: 'ignore' }); } catch (x) { return next(x.message); }
            p.on('error', (x) => next(x.message));
            p.on('exit', (c) => { if (this.proc === p) this.proc = null; if (c && Date.now() - t0 < 1500) next('exit ' + c); });
            const t0 = Date.now();
            // still going after 1.5 s (or ended well): this player works
            setTimeout(() => { if (!done) { done = true; this.player = bin; res(true); } }, 1500);
            this.proc = p;
            setTimeout(() => { if (this.proc === p) this.stop(); }, PLAY_MS);
        });
        return tryAt(0);
    }
    stop() { if (this.proc) { try { this.proc.kill('SIGTERM'); } catch (e) { /* ended */ } this.proc = null; } }

    /** The head unit's addresses a phone on the same network can reach. */
    addresses() {
        const out = [], n = os.networkInterfaces();
        Object.keys(n).forEach((k) => (n[k] || []).forEach((a) => { if ((a.family === 'IPv4' || a.family === 4) && !a.internal) out.push(a.address); }));
        return out;
    }
    /** The address the phone reaches: the uplink's lease (phone hotspot or USB), else the car's own Wi-Fi. */
    address() {
        try { const l = JSON.parse(fs.readFileSync(LEASE, 'utf8')); if (l && l.ip) return l.ip; } catch (e) { /* no uplink now */ }
        const a = this.addresses();
        return a.indexOf(CAR_WIFI) >= 0 ? CAR_WIFI : a[0] || null;
    }
    url() { const a = this.address(); return a ? 'http://' + a + ':' + PORT + '/?k=' + this.code : null; }
    serving() { return !!this.server && Date.now() < this.until; }

    serve(on) {
        if (!on) { if (this.server) { try { this.server.close(); } catch (e) { /* closed */ } } this.server = null; return; }
        this.until = Date.now() + SERVE_MS;
        if (this.server) return;
        this.code = Math.random().toString(36).slice(2, 8);
        const srv = this.server = http.createServer((req, res) => this._req(req, res));
        srv.on('error', (e) => {
            this.note = e.code === 'EADDRINUSE' ? 'Turn off Phone access in the MGU Store first' : 'Phone page could not start: ' + e.message;
            this.server = null;
        });
        srv.on('listening', () => { if (/Phone access|could not start/.test(this.note)) this.note = ''; });
        srv.listen(PORT, '0.0.0.0');
        const t = setInterval(() => { if (!this.serving()) { clearInterval(t); this.serve(false); } }, 5000);
    }

    _req(req, res) {
        const u = new URL(req.url, 'http://car'), send = (code, body, type) => { res.writeHead(code, { 'Content-Type': type || 'text/plain; charset=utf-8' }); res.end(body); };
        if (u.searchParams.get('k') !== this.code) return send(403, 'Scan the QR code on the car\'s screen again.');
        this.until = Date.now() + SERVE_MS;
        if (req.method === 'GET' && u.pathname === '/') return send(200, PAGE, 'text/html; charset=utf-8');
        // what the app found in this car (seat controls, chime, player, car state): to copy and send for support
        if (req.method === 'GET' && u.pathname === '/report') { let t; try { t = this.report ? this.report() : 'no report'; } catch (e) { t = 'report failed: ' + e.message; } return send(200, t); }
        if (req.method !== 'POST') return send(404, 'Not here');
        const chunks = []; let size = 0, over = false;
        req.on('data', (c) => { size += c.length; if (size > UP_MAX) { over = true; req.destroy(); } else chunks.push(c); });
        req.on('end', () => {
            if (over) return send(413, 'Too big (3 MB at most)');
            const body = Buffer.concat(chunks);
            try {
                if (u.pathname === '/upload') {
                    if (wavSecs(body) === null) return send(400, 'Not a WAV file');
                    this.add(u.searchParams.get('name'), body, '.wav');
                    return send(200, 'Added to the car');
                }
                if (u.pathname === '/link') {
                    const j = JSON.parse(body.toString('utf8'));
                    this.note = 'Downloading ' + cleanName(j.name) + '...';
                    this.fetch(j.url).then(([buf, ext]) => this.add(j.name, buf, ext))
                        .catch((e) => { this.note = 'Download failed: ' + e.message; this.log.warn('sounds: ' + e.message); });
                    return send(200, 'The car is downloading it: watch its screen');
                }
            } catch (e) { return send(400, e.message); }
            return send(404, 'Not here');
        });
    }

    /** Downloads a sound file over the car's internet: [buffer, extension]. */
    fetch(url, hops) {
        return new Promise((ok, fail) => {
            let u;
            try { u = new URL(String(url)); } catch (e) { return fail(new Error('not a link')); }
            if (!/^https?:$/.test(u.protocol)) return fail(new Error('only http and https links'));
            (u.protocol === 'https:' ? https : http).get(u, { timeout: 20000 }, (r) => {
                if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location && (hops || 0) < 3) { r.resume(); return ok(this.fetch(new URL(r.headers.location, u).href, (hops || 0) + 1)); }
                if (r.statusCode !== 200) { r.resume(); return fail(new Error('the site answered ' + r.statusCode)); }
                const type = String(r.headers['content-type'] || '').split(';')[0].trim();
                const ext = EXT[type] || (/\.(mp3|m4a|wav|ogg|aac)$/i.exec(u.pathname) || [])[0];
                if (!ext) { r.resume(); return fail(new Error('not a sound file (' + (type || 'unknown') + ')')); }
                const parts = []; let n = 0;
                r.on('data', (c) => { n += c.length; if (n > DL_MAX) { r.destroy(); fail(new Error('over 6 MB')); } else parts.push(c); });
                r.on('end', () => { if (n <= DL_MAX) ok([Buffer.concat(parts), ext.toLowerCase()]); });
            }).on('error', fail).on('timeout', function () { this.destroy(new Error('no answer')); });
        });
    }
}

/* The phone page: pick a song, cut up to 10 s, send it as a 22 kHz mono WAV (small, and every player takes WAV). */
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Welcome Show sounds</title><style>
body{background:#0c0d0f;color:#e8e8ea;font-family:system-ui,sans-serif;margin:0;padding:20px;max-width:520px}
h1{font-size:22px;margin:0 0 4px}.sub{color:#ff7a1a;font-weight:700;font-size:13px;letter-spacing:1px;margin-bottom:18px}
.box{background:#1d1e23;padding:16px;margin-bottom:16px;border-top:3px solid #f5b800}
label{display:block;color:#9a9da6;font-size:12px;font-weight:700;letter-spacing:1px;margin:12px 0 6px}
input,button{font-size:16px;width:100%;box-sizing:border-box;padding:12px;border:0;border-radius:4px}
input{background:#2a2b30;color:#fff}button{background:#f5b800;color:#111;font-weight:700;margin-top:12px}
button.alt{background:#2a2b30;color:#fff}#msg{margin-top:12px;color:#3ec46d}input[type=range]{padding:0}
</style></head><body><h1>WELCOME SHOW</h1><div class="sub">ADD A SOUND TO YOUR CAR</div>
<div class="box"><label>1. PICK A SONG OR SOUND</label><input type="file" id="f" accept="audio/*">
<label>2. START AT <span id="st">0.0</span> s</label><input type="range" id="s" min="0" max="0" step="0.1" value="0">
<label>LENGTH <span id="ln">6.0</span> s (10 at most)</label><input type="range" id="l" min="1" max="10" step="0.5" value="6">
<label>NAME</label><input id="n" maxlength="30" placeholder="My welcome">
<button class="alt" id="p">Listen</button><button id="u">Send to the car</button></div>
<div class="box"><label>OR PASTE A LINK TO A SOUND FILE (THE CAR DOWNLOADS IT)</label><input id="url" placeholder="https://...">
<button id="g">Send link to the car</button></div><div id="msg"></div>
<div class="box"><label>CAR REPORT (SEAT CONTROLS, CHIME, PLAYER)</label><button class="alt" id="r">Open the report, then copy and send it</button></div>
<script>
const k=new URLSearchParams(location.search).get('k'),$=(i)=>document.getElementById(i),msg=(t,bad)=>{$('msg').textContent=t;$('msg').style.color=bad?'#ff7a1a':'#3ec46d'};
let buf=null,ac=null,src=null;
$('f').onchange=async()=>{const f=$('f').files[0];if(!f)return;msg('Reading...');ac=ac||new AudioContext();
try{buf=await ac.decodeAudioData(await f.arrayBuffer());$('s').max=Math.max(0,buf.duration-1).toFixed(1);if(!$('n').value)$('n').value=f.name.replace(/\\.[^.]*$/,'').slice(0,30);msg('Ready: '+buf.duration.toFixed(1)+' s')}catch(e){msg('This file could not be read',1)}};
$('s').oninput=()=>$('st').textContent=(+$('s').value).toFixed(1);$('l').oninput=()=>$('ln').textContent=(+$('l').value).toFixed(1);
$('p').onclick=()=>{if(!buf)return;if(src)src.stop();src=ac.createBufferSource();src.buffer=buf;src.connect(ac.destination);src.start(0,+$('s').value,+$('l').value)};
function wav(){const R=22050,from=+$('s').value,len=Math.min(+$('l').value,buf.duration-from),n=Math.floor(len*R),out=new DataView(new ArrayBuffer(44+n*2)),
ch=[...Array(buf.numberOfChannels).keys()].map(c=>buf.getChannelData(c)),k2=buf.sampleRate/R,w=(o,s)=>[...s].forEach((c,i)=>out.setUint8(o+i,c.charCodeAt(0)));
w(0,'RIFF');out.setUint32(4,36+n*2,true);w(8,'WAVEfmt ');out.setUint32(16,16,true);out.setUint16(20,1,true);out.setUint16(22,1,true);out.setUint32(24,R,true);out.setUint32(28,R*2,true);out.setUint16(32,2,true);out.setUint16(34,16,true);w(36,'data');out.setUint32(40,n*2,true);
for(let i=0;i<n;i++){const j=Math.floor((from*buf.sampleRate)+i*k2);let v=0;ch.forEach(c=>v+=c[j]||0);v/=ch.length;
const fade=Math.min(1,i/(R*0.02),(n-i)/(R*0.3));out.setInt16(44+i*2,Math.max(-1,Math.min(1,v*fade))*32767,true)}return out.buffer}
$('u').onclick=async()=>{if(!buf)return msg('Pick a song first',1);msg('Sending...');
const r=await fetch('/upload?k='+k+'&name='+encodeURIComponent($('n').value),{method:'POST',body:wav()}).catch(()=>null);msg(r?await r.text():'The car did not answer',!r||!r.ok)};
$('g').onclick=async()=>{const r=await fetch('/link?k='+k,{method:'POST',body:JSON.stringify({url:$('url').value,name:$('n').value||'My sound'})}).catch(()=>null);msg(r?await r.text():'The car did not answer',!r||!r.ok)};
$('r').onclick=()=>{location.href='/report?k='+k};
</script></body></html>`;

module.exports = { Sounds, wavSecs, cleanName, PORT };

if (require.main === module) {
    // self-check: node sounds.js  (a WAV's length, the upload server with and without the code)
    const assert = require('assert');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'snd-'));
    const n = 22050, b = Buffer.alloc(44 + n * 2);
    b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
    b.writeUInt32LE(22050, 24); b.writeUInt32LE(44100, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
    assert(Math.abs(wavSecs(b) - 1) < 0.001, 'wav length');
    assert.strictEqual(wavSecs(Buffer.from('not a wav')), null);
    const s = new Sounds(dir, { info() {}, warn() {} });
    s.serve(true);
    const post = (q, body) => new Promise((ok) => { const r = http.request({ host: '127.0.0.1', port: PORT, path: q, method: 'POST' }, (x) => { x.resume(); x.on('end', () => ok(x.statusCode)); }); r.end(body); });
    setTimeout(async () => {
        assert.strictEqual(await post('/upload?k=wrong&name=x', b), 403, 'no code, no upload');
        assert.strictEqual(await post('/upload?k=' + s.code + '&name=Salam', b), 200);
        assert.strictEqual(await post('/upload?k=' + s.code + '&name=x', Buffer.from('nope')), 400);
        assert.strictEqual(s.list.length, 1); assert.strictEqual(s.list[0].name, 'Salam');
        assert.strictEqual(new Sounds(dir, s.log).list.length, 1, 'kept');
        s.remove(s.list[0].id); assert.strictEqual(s.list.length, 0);
        s.serve(false);
        console.log('sounds.js: ok');
        process.exit(0);
    }, 200);
}
