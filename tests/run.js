'use strict';
// Every self-check, no car needed: node tests/run.js
const { execFileSync } = require('child_process');
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
// msp_ui.js is copied into each app (an app is built from its own folder): the copies must stay the same
const ui = fs.readFileSync(path.join(root, 'shared', 'msp_ui.js'), 'utf8');
['msp_fuelcost', 'msp_shiftcoach', 'msp_welcome'].forEach((a) => {
    if (fs.readFileSync(path.join(root, 'apps', a, 'msp_ui.js'), 'utf8') !== ui) throw new Error(a + '/msp_ui.js differs from shared/msp_ui.js');
});
console.log('msp_ui.js copies: ok');
['tests/fuelcost.js', 'apps/msp_shiftcoach/coach.js', 'apps/msp_welcome/welcome.js', 'apps/msp_welcome/sounds.js', 'tests/stealth_flm2.js']
    .forEach((f) => execFileSync(process.execPath, [path.join(root, f)], { stdio: 'inherit', timeout: 30000 }));
