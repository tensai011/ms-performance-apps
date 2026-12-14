'use strict';
/**
 * list.js - the cameras: OpenStreetMap's for Iraq (highway=speed_camera, ODbL), downloaded in the car and kept in
 * osm-cameras.json, plus the driver's own (my-cameras.json), added with "Add camera here".
 *
 *   const list = new List(dataDir, log);
 *   list.all()                      every camera: { lat, lon, limit, mine }
 *   await list.download()           -> number of OSM cameras, or throws
 *   list.add({ lat, lon }, limit)   list.removeNear({ lat, lon }) -> true when one within 100 m went
 *   list.age()                      ms since the last download, Infinity if never
 */
const fs = require('fs');
const path = require('path');
const https = require('https');
const { parseLimit, distance } = require('./cams');

const HOST = 'overpass-api.de';
// Iraq by its ISO code; nodes tagged as speed cameras, and the cameras of enforcement relations
const QUERY = '[out:json][timeout:60];area["ISO3166-1"="IQ"][admin_level=2]->.a;' +
    '(node["highway"="speed_camera"](area.a);node(r:"device")(area.a);rel["type"="enforcement"]["enforcement"~"maxspeed|average_speed"](area.a););out body;';

/** Overpass JSON -> [{ lat, lon, limit }]; a relation's maxspeed goes to its devices. */
function parseOverpass(j) {
    const els = (j && j.elements) || [], byId = new Map(), out = new Map();
    els.forEach((e) => { if (e.type === 'node') byId.set(e.id, e); });
    els.forEach((e) => {
        if (e.type === 'node' && e.tags && e.tags.highway === 'speed_camera') out.set(e.id, { lat: e.lat, lon: e.lon, limit: parseLimit(e.tags.maxspeed) });
    });
    els.forEach((e) => {
        if (e.type !== 'relation') return;
        const limit = parseLimit(e.tags && e.tags.maxspeed);
        (e.members || []).filter((m) => m.type === 'node' && m.role === 'device').forEach((m) => {
            const n = byId.get(m.ref);
            if (!n) return;
            const c = out.get(n.id) || { lat: n.lat, lon: n.lon, limit: null };
            if (c.limit == null) c.limit = limit;
            out.set(n.id, c);
        });
    });
    return Array.from(out.values()).filter((c) => isFinite(c.lat) && isFinite(c.lon));
}

function readJson(file, dflt) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return dflt; } }
function writeJson(file, v) { fs.writeFileSync(file + '.tmp', JSON.stringify(v)); fs.renameSync(file + '.tmp', file); }

class List {
    constructor(dir, log) {
        this.log = log;
        this.osmFile = path.join(dir, 'osm-cameras.json');
        this.myFile = path.join(dir, 'my-cameras.json');
        const o = readJson(this.osmFile, { at: 0, cams: [] });
        this.osm = o.cams || []; this.osmAt = o.at || 0;
        this.mine = readJson(this.myFile, []);
        this._join();
    }
    _join() { this.list = this.osm.concat(this.mine.map((c) => Object.assign({ mine: true }, c))); }
    all() { return this.list; }
    age() { return this.osmAt ? Date.now() - this.osmAt : Infinity; }
    add(pos, limit) {
        this.mine.push({ lat: +pos.lat.toFixed(6), lon: +pos.lon.toFixed(6), limit: limit || null });
        writeJson(this.myFile, this.mine); this._join();
    }
    removeNear(pos) {
        let best = -1, bestD = 100;
        this.mine.forEach((c, i) => { const d = distance(pos, c); if (d < bestD) { best = i; bestD = d; } });
        if (best < 0) return false;
        this.mine.splice(best, 1); writeJson(this.myFile, this.mine); this._join();
        return true;
    }
    download() {
        return new Promise((resolve, reject) => {
            const body = 'data=' + encodeURIComponent(QUERY);
            const req = https.request({ host: HOST, path: '/api/interpreter', method: 'POST', timeout: 90000,
                headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body), 'User-Agent': 'mgu-speedcam/1.0' } }, (res) => {
                const parts = [];
                res.on('data', (d) => parts.push(d));
                res.on('end', () => {
                    if (res.statusCode !== 200) return reject(new Error('OpenStreetMap answered ' + res.statusCode));
                    let cams;
                    try { cams = parseOverpass(JSON.parse(Buffer.concat(parts).toString('utf8'))); } catch (e) { return reject(new Error('bad answer: ' + e.message)); }
                    this.osm = cams; this.osmAt = Date.now();
                    writeJson(this.osmFile, { at: this.osmAt, cams }); this._join();
                    this.log.info('cameras: ' + cams.length + ' from OpenStreetMap');
                    resolve(cams.length);
                });
            });
            req.on('timeout', () => req.destroy(new Error('no answer in 90 s')));
            req.on('error', reject);
            req.end(body);
        });
    }
}

module.exports = { List, parseOverpass };

if (require.main === module) {
    const assert = require('assert');
    const j = { elements: [
        { type: 'node', id: 1, lat: 33.1, lon: 44.1, tags: { highway: 'speed_camera', maxspeed: '100' } },
        { type: 'node', id: 2, lat: 33.2, lon: 44.2, tags: { highway: 'speed_camera' } },
        { type: 'node', id: 3, lat: 33.3, lon: 44.3 },
        { type: 'relation', id: 9, tags: { type: 'enforcement', enforcement: 'maxspeed', maxspeed: '80' }, members: [{ type: 'node', ref: 2, role: 'device' }, { type: 'node', ref: 3, role: 'device' }] },
    ] };
    const c = parseOverpass(j);
    assert.deepStrictEqual(c, [{ lat: 33.1, lon: 44.1, limit: 100 }, { lat: 33.2, lon: 44.2, limit: 80 }, { lat: 33.3, lon: 44.3, limit: 80 }]);
    const os = require('os'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cams-'));
    const l = new List(dir, { info() {} });
    l.add({ lat: 33.5, lon: 44.5 }, 60);
    assert.strictEqual(new List(dir, {}).all().length, 1, 'kept');
    assert.strictEqual(l.removeNear({ lat: 33.5005, lon: 44.5 }), true);
    assert.strictEqual(l.all().length, 0);
    console.log('list.js: ok');
}
