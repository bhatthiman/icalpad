// Checks the cases and the scoring without any model: node tools/on-device-eval/selftest.js
const { Core, Basic } = require('../../dist/ai.cjs');
const { START, SETS, I } = require('./cases.js');
const S = require('./score.js')(Core, Basic);
let pass = 0, fail = 0;
const ok = (c, label, extra) => { if (c) pass++; else { fail++; console.log('FAIL ' + label + (extra !== undefined ? '\n   ' + JSON.stringify(extra).slice(0, 400) : '')); } };
const J = o => JSON.stringify(o);

// The starting worksheets are valid and complete.
for (const [k, f] of Object.entries(START)) { const r = Basic.check(f); ok(!r.dropped.length && r.form.items.length === f.items.length, `start ${k} passes iCalPad's checks`, r.dropped); }
// Every expected unit is one iCalPad knows; every follow-up's expected givens too.
for (const set of Object.values(SETS)) {
  for (const c of set.first) if (Array.isArray(c.expect)) for (const e of c.expect) ok((() => { try { Core.unitInfo(e.unit); return true; } catch (x) { return false; } })(), `${c.id}: unit ${e.unit}`);
  for (const c of set.follow) { ok(!!START[c.start], `${c.id}: start ${c.start}`); for (const [n, [, u]] of Object.entries(c.givens)) ok((() => { try { Core.unitInfo(u); return true; } catch (x) { return false; } })(), `${c.id}: ${n} unit ${u}`); }
}
// A right answer passes and a wrong one fails.
const T1 = SETS.dev.first[0];
ok(S.first(S.finalFirst(J(START.BEAM)), T1).ok, 'the beam worksheet passes T1');
const wrong = JSON.parse(J(START.BEAM)); wrong.items[1].value = 10;
ok(!S.first(S.finalFirst(J(wrong)), T1).ok, 'a wrong load fails T1');
ok(S.first({ kind: 'not_supported', title: '', items: [] }, SETS.dev.first.find(c => c.expect === 'not_supported')).ok, 'not_supported passes the essay case');
const quad = { kind: 'worksheet', title: '', items: [I('solve', { name: 'x', expr: 'x^2 - 5*x + 6 = 0' })] };
ok(S.first(S.finalFirst(J(quad)), SETS.dev.first.find(c => c.roots)).ok, 'a solve line passes the quadratic');
const ke = { kind: 'worksheet', title: '', items: [I('given', { name: 'm', value: 1200, unit: 'kg' }), I('given', { name: 'v', value: 25, unit: 'm/s' }), I('formula', { name: 'KE', expr: '0.5*m*v^2' }), I('result', { expr: 'KE', unit: 'kJ' })] };
ok(!S.first(S.raw(J(ke)), SETS.dev.first.find(c => /H6/.test(c.id))).ok && S.first(S.finalFirst(J(ke)), SETS.dev.first.find(c => /H6/.test(c.id))).ok, 'm as a mass: wrong alone (m means meters), right after the code rules');
// Follow-ups: the start form fails a change; the changed form passes.
const F1 = SETS.dev.follow[0];
ok(!S.follow(START.BEAM, F1).ok, 'the unchanged beam fails F1');
const changed = JSON.parse(J(START.BEAM)); changed.items[2].value = 8;
ok(S.follow(changed, F1).ok, 'span 8 m passes F1', S.follow(changed, F1));
ok(S.follow(S.finalFollow(START.BEAM, J(START.BEAM), F1.msg), F1).ok, 'code alone applies "Make the span 8 m" when the model changes nothing');
const F6 = SETS.dev.follow.find(c => /remove/.test(c.id));
ok(S.follow(S.finalFollow(START.BEAM, J(START.BEAM), F6.msg), F6).ok, 'remove the check');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
