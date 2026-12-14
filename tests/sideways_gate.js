const core = require('../sources/sideways-mgu/apps/sideways/sideways_core');
const log = { info() {}, warn: (m) => console.log('WARN', m) };
const st = {}; const app = core.createApp({ log, idrive: 'id8', http: () => Promise.reject(new Error('x')), signer: null, leaderboardUrl: '', load: (k) => st[k] || null, save: (k, v) => { st[k] = v; } });
const R = new core.rec.Rec(1 << 17); let t = 0;
const feed = (n, s) => { for (let i = 0; i < n; i++) { t += 0.02; app.input(Object.assign({ t, ax: 0, ay: 0, yawRate: 0, steerWheel: 0, wheel: [0, 0, 0, 0], brake: 0, speed: 0, ready: true }, s)); } app.frame(R, 1 / 60, 2289, 720); };
// parked, wheel turned 400 deg
feed(200, { steerWheel: 400, ax: 0.3, ay: 0.2, sport: false, tractionOff: false });
let p = app.state; require('assert')(p.speed === 0 && p.x === 0 && app.metrics.af === 0, 'parked: nothing moves');
// daily driving, hard corner with yaw + lateral g (would look like a slide)
const w = 15 / 0.33;
feed(500, { speed: 15, wheel: [w, w, w, w], yawRate: 0.6, ay: 7, steerWheel: 60, sport: false, tractionOff: false });
require('assert')(Math.abs(app.metrics.beta) < 1 && app.score.total === 0, 'daily driving: no drift');
// sport + traction off, power slide: rear spinning, yaw high, lateral g
feed(500, { speed: 12, wheel: [w * 0.8, w * 0.8, w * 1.3, w * 1.3], yawRate: 0.9, ay: 8, steerWheel: -90, sport: true, tractionOff: true });
const assert = require('assert'); assert(app.metrics.beta > 10 && app.score.chain > 0, 'drift mode scores'); console.log('sideways gate: ok (parked still, daily grip, drift mode scores)');
