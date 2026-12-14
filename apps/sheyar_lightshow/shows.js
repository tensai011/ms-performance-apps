'use strict';
/**
 * shows.js - the light shows. Written by MS Performance. Each is a list of steps (the lights lit in a step) and a
 * step's length; loops make it about 15-30 s. Lights: high, fog, cornL / cornR (cornering), indL / indR
 * (indicators), parkL / parkR, brake, reverse, rearFog.
 *
 *   SHOWS: [{ id, name, beatMs, loops, steps }]    get(id) -> a show (Aeroplane: a new random one each time)
 */
const rep = (n, steps) => [].concat.apply([], Array.from({ length: n }, () => steps));
const FRONT_ROW = ['indL', 'parkL', 'cornL', 'fog', 'high', 'cornR', 'parkR', 'indR'];
const ALL = ['high', 'fog', 'cornL', 'cornR', 'indL', 'indR', 'parkL', 'parkR', 'brake', 'reverse', 'rearFog'];

const SHOWS = [
    { id: 'police', name: 'Police', beatMs: 150, loops: 10,
        steps: [['cornL'], [], ['cornL'], [], ['cornL'], [], ['cornR'], [], ['cornR'], [], ['cornR'], [], ['high'], [], ['high'], []] },
    { id: 'strobe', name: 'Strobe', beatMs: 150, loops: 40, steps: [['high'], []] },
    { id: 'inturn', name: 'In turn', beatMs: 250, loops: 10, steps: [['indL', 'cornL'], [], ['indR', 'cornR'], []] },
    { id: 'fastlr', name: 'Fast L / R', beatMs: 150, loops: 40, steps: [['indL'], ['indR']] },
    { id: 'knight', name: 'Knight Rider', beatMs: 150, loops: 6, steps: FRONT_ROW.concat(FRONT_ROW.slice(1, -1).reverse()).map((l) => [l]) },
    { id: 'heartbeat', name: 'Heartbeat', beatMs: 150, loops: 8, steps: [['high'], [], ['high'], [], [], [], [], []] },
    { id: 'frontrear', name: 'Front / Rear', beatMs: 200, loops: 12, steps: [['high', 'fog'], [], ['brake', 'rearFog'], []] },
    { id: 'sweep', name: 'Sweep', beatMs: 200, loops: 5, steps: [['indL'], ['parkL'], ['fog'], ['parkR'], ['indR'], ['brake'], ['reverse'], ['rearFog'], [], []] },
    { id: 'rear', name: 'Rear only', beatMs: 250, loops: 12, steps: [['brake'], ['reverse'], ['rearFog'], []] },
    { id: 'aeroplane', name: 'Aeroplane', beatMs: 180, loops: 4, steps: null },
    { id: 'show', name: 'Light show', beatMs: 200, loops: 1, steps: [].concat(
        ALL.map((l) => [l]),                                       // every light once, front to back
        rep(4, [['indL', 'parkL'], ['indR', 'parkR']]),            // side to side
        rep(6, [['high'], []]),                                    // strobe
        rep(3, [['high', 'fog'], ['brake', 'rearFog']]),           // front, back
        [['brake', 'rearFog', 'reverse'], [], ['high', 'fog'], []]) },  // the end
];

/** Aeroplane: a double high-beam flash every 8 steps, single random lights between; new each press. */
function aeroplane(rand) {
    rand = rand || Math.random;
    const pool = ALL.filter((l) => l !== 'high');
    return Array.from({ length: 32 }, (_, i) => (i % 8 === 0 || i % 8 === 2 ? ['high'] : rand() < 0.7 ? [pool[Math.floor(rand() * pool.length)]] : []));
}

function get(id) {
    const s = SHOWS.find((x) => x.id === id);
    if (!s) return null;
    return Object.assign({}, s, { steps: s.steps || aeroplane() });
}

/** Test lights: each light three steps on, one off, so the driver sees which ones this car flashes. */
const TEST = { id: 'test', name: 'Test lights', beatMs: 400, loops: 1, steps: [].concat.apply([], ALL.map((l) => [[l], [l], [l], []])) };

module.exports = { SHOWS, get, TEST, ALL };

if (require.main === module) {
    const assert = require('assert');
    const { FN, MAX_MS } = require('./lights');
    SHOWS.concat([TEST]).forEach((s0) => {
        const s = get(s0.id) || s0;
        assert.ok(s.steps.length && s.steps.every((st) => st.every((l) => FN[l] !== undefined)), s.name + ': known lights only');
        // a step of n lights takes n requests of ~200 ms: the play time, at least the beats'
        const ms = s.steps.reduce((t, st) => t + Math.max(s.beatMs, st.length * 200), 0) * s.loops;
        assert.ok(ms >= 8000 && ms <= MAX_MS * 1.6, s.name + ': ' + Math.round(ms / 1000) + ' s');
    });
    console.log('shows.js: ok (' + SHOWS.length + ' shows)');
}
