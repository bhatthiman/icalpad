// Bundles the on-device evaluation into one script: node tools/on-device-eval/build.js -> tools/on-device-eval/eval.bundle.js
// The bundle carries the basic-mode code under test (src/73-basic.js), the cases, the scoring, the runner and the
// pictures. It uses the page's own math engine (window.iCalPad.Core), so it runs on any iCalPad page.
const fs = require('fs'), path = require('path');
const here = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
const basic = fs.readFileSync(path.join(__dirname, '../../src/73-basic.js'), 'utf8').replace(/\nif \(typeof module !== 'undefined'\) module\.exports = Basic;\s*$/, '\n');
const images = {};
for (const n of ['beam', 'proj', 'circle', 'ohm', 'column', 'ke']) images[n] = 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, 'images', n + '.png')).toString('base64');
const out = `/* iCalPad on-device evaluation bundle, built ${new Date().toISOString()} */
(function () {
'use strict';
if (!window.iCalPad || !window.iCalPad.Core) throw new Error('Open an iCalPad page first.');
const Core = window.iCalPad.Core;
${basic}
${here('cases.js')}
${here('score.js')}
const EvalCases = window.EvalCases, EvalMakeScore = window.EvalMakeScore;
const EvalImages = ${JSON.stringify(images)};
${here('run.js')}
window.EvalBasic = Basic;
})();
`;
fs.writeFileSync(path.join(__dirname, 'eval.bundle.js'), out);
// A second bundle that only scores saved answers again (it does not touch window.__ev).
const re = `/* iCalPad on-device evaluation: re-scoring bundle, built ${new Date().toISOString()} */
(function () {
'use strict';
const Core = window.iCalPad.Core;
${basic}
${here('cases.js')}
${here('score.js')}
const EvalCases = window.EvalCases, EvalMakeScore = window.EvalMakeScore;
${here('rescore.js')}
})();
`;
fs.writeFileSync(path.join(__dirname, 'rescore.bundle.js'), re);
console.log(`eval.bundle.js ${(out.length / 1024).toFixed(0)} KB`);
