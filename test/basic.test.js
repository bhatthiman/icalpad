// Basic mode (Gemini Nano) tests, no model involved: node test/basic.test.js
// The schema, the parser checks, the follow-up guards, the change list and new-versus-change detection.
const { Core } = require('../dist/ai.cjs');
global.Core = Core;
const B = require('../dist/ai.cjs').Basic;
let pass = 0, fail = 0;
const ok = (c, label, extra) => { if (c) pass++; else { fail++; console.log('FAIL ' + label + (extra !== undefined ? '\n   ' + JSON.stringify(extra).slice(0, 500) : '')); } };
const I = (type, o = {}) => ({ type, name: '', value: 0, unit: '', expr: '', text: '', label: '', ...o });
const form = (items, title = 'Test') => ({ kind: 'worksheet', title, items });
const raw = (items, kind = 'worksheet', title = 'T') => JSON.stringify({ kind, title, items });
const lines = f => f.items.map(i => B.line(i).src);
const BEAM = form([
  I('given', { name: 'w', value: 12, unit: 'kN/m', label: 'uniform load' }), I('given', { name: 'L', value: 6, unit: 'm', label: 'span' }),
  I('given', { name: 'E', value: 200, unit: 'GPa', label: 'elastic modulus' }), I('given', { name: 'I', value: 8e7, unit: 'mm^4', label: 'second moment of area' }),
  I('formula', { name: 'M_max', expr: 'w*L^2/8', label: 'largest moment' }), I('result', { expr: 'M_max', unit: 'kN*m' }),
  I('formula', { name: 'delta', expr: '5*w*L^4/(384*E*I)', label: 'midspan deflection' }), I('result', { expr: 'delta', unit: 'mm' }),
  I('check', { expr: 'delta <= L/360' }),
], 'Beam check');
const value = (f, n) => (f.items.find(i => i.name === n) || {}).value;
const unit = (f, n) => (f.items.find(i => i.name === n) || {}).unit;
const res = f => Object.fromEntries(B.results(f).map(r => [r.what, r.value ?? r.err]));
const follow = (cur, items, msg) => B.finishCorrection(cur, raw(items), msg).form;


// ---------- schema ----------
{
  const s = B.SCHEMA, item = s.properties.items.items;
  ok(s.type === 'object' && s.required.join() === 'kind,title,items' && s.additionalProperties === false, 'schema: top level');
  ok(item.required.length === 7 && item.required.every(k => item.properties[k]) && item.additionalProperties === false, 'schema: every item field is required');
  ok(JSON.stringify(item.properties.type.enum) === JSON.stringify(B.TYPES), 'schema: item types');
  ok(!/\d/.test(B.INSTRUCTIONS.replace(/m\/s\^2|"" or 0/g, '')), 'instructions carry no numbers (a small model copies them)', B.INSTRUCTIONS.match(/\d+/g));
  ok(/Never calculate anything yourself/.test(B.INSTRUCTIONS) && /not_supported/.test(B.INSTRUCTIONS), 'instructions: never compute, out-of-scope kind');
}

// ---------- reading and checking a first answer ----------
{
  ok(B.parseAnswer('not json') === null && B.parseAnswer('[1]') === null && B.parseAnswer('```json\n{"kind":"worksheet"}\n```').kind === 'worksheet', 'parseAnswer');
  const r = B.finishFirst(raw([
    I('given', { name: 'w', value: 12, unit: 'kN/m' }), I('given', { name: 'L', value: 6, unit: 'm' }),
    I('given', { name: 'M_max', value: 54, unit: 'kN·m' }),                     // a handwritten answer written as an input
    I('formula', { name: 'M_max', expr: 'w·L²/8' }), I('formula', { name: 'δ_max', expr: '5 w L⁴/(384 E I)' }),
    I('given', { name: 'E', value: 200, unit: 'GPa' }),                          // defined after it is used
    I('result', { expr: 'M_max', unit: 'kN-m' }), I('formula', { name: 'bad', expr: 'w*(L' }), I('given', { name: 'q', value: 3, unit: 'furlongs' }),
    I('check', { expr: 'M_max is fine' }), I('text', { text: 'So M = 54 kN m.' }), I('foo', {}),
  ]));
  const L = lines(r.form);
  ok(L.includes('M_max := w*L^2/8') && !L.some(l => /M_max := 54/.test(l)), 'a computed value written as an input is dropped for its formula', L);
  ok(L.includes('delta_max := 5 w L^4/(384 E I)'), 'Greek letters, superscripts and middle dots are normalized', L);
  ok(L.includes('M_max = kN*m'), 'unit spellings are normalized (kN-m)', L);
  const reasons = r.dropped.map(d => d.reason).join(' | ');
  ok(/computed by a formula/.test(reasons) && /furlongs/.test(reasons) && /needs <=/.test(reasons) && /computed value/.test(reasons), 'dropped items say why', reasons);
  let parseMsg = ''; try { Core.parseStatement('bad := w*(L'); } catch (e) { parseMsg = e.message; }
  ok(r.dropped.some(d => d.item.name === 'bad' && d.reason === parseMsg), 'a line iCalPad cannot read is dropped with the parser message', r.dropped);
  ok(!r.form.items.some(i => i.type === 'foo'), 'unknown item types are ignored');
  const n = B.finishFirst(raw([], 'not_supported')); ok(n.form.kind === 'not_supported', 'not_supported passes through');
}
{
  // m for a mass, where m also means meters, is renamed so the unit keeps working
  const r = B.finishFirst(raw([I('given', { name: 'm', value: 5, unit: 'kg' }), I('given', { name: 'h', value: 3, unit: 'm' }), I('given', { name: 'g', value: 9.81, unit: 'm/s^2' }), I('formula', { name: 'E_p', expr: 'm*g*h' }), I('result', { expr: 'E_p', unit: 'J' })]));
  ok(lines(r.form).includes('m_1 := 5 kg') && lines(r.form).includes('E_p := m_1*g*h') && /Renamed m to m_1/.test(r.notes.join()), 'a variable named like a used unit is renamed', [lines(r.form), r.notes]);
  ok(res(r.form)['E_p'] === '147.15 J', 'and iCalPad computes with it', res(r.form));
  // g alone (no grams used) keeps its name
  const p = B.finishFirst(raw([I('given', { name: 'v0', value: 20, unit: 'm/s' }), I('given', { name: 'theta', value: 35, unit: 'deg' }), I('given', { name: 'g', value: 9.81, unit: 'm/s^2' }), I('formula', { name: 'R', expr: 'v0^2*sin(2*theta)/g' }), I('formula', { name: 'H', expr: 'v0^2*sin(theta)^2/(2*g)' })]));
  const rr = res(p.form);
  ok(lines(p.form).includes('g := 9.81 m/s^2') && rr.R === '38.3157 m' && rr.H === '6.70724 m', 'projectile: R and H computed by iCalPad, shown with result lines added', [lines(p.form), rr]);
  // solve and check
  const q = B.finishFirst(raw([I('solve', { name: 'x', expr: 'x^2 - 5*x + 6 = 0' })]));
  ok(res(q.form)['x from x^2 - 5*x + 6 = 0'] === '[3; 2]', 'solve: both roots from iCalPad', res(q.form));
  const q2 = B.finishFirst(raw([I('solve', { name: '', expr: 'x^2 - 4' })]));
  ok(lines(q2.form)[0] === 'solve(x^2 - 4 = 0, x) ->', 'solve: "= 0" added and the unknown found', lines(q2.form));
}
{
  const r = B.finishFirst(raw(BEAM.items));
  ok(JSON.stringify(res(r.form)) === JSON.stringify({ M_max: '54 kN*m', delta: '12.6562 mm', 'delta <= L/360': 'OK' }), 'beam: iCalPad computes M, delta and the check, with enough digits', res(r.form));
  const rows = B.describe(r.form, 'w = 12 kN/m, span 6 m, E = 200 GPa', false);
  ok(rows.find(x => x.name === 'I').source === 'assumed' && rows.find(x => x.name === 'w').source === 'read' && rows.find(x => x.name === 'L').source === 'read', 'table: values not in the message are marked assumed', rows.map(x => x.name + ':' + x.source));
  ok(B.describe(r.form, '', true).find(x => x.name === 'I').source === 'read from the picture', 'table: with a picture, values are read from the picture');
  ok(B.describe(r.form, 'I = 0.00008 m^4', false).find(x => x.name === 'I').source === 'read', 'table: the same value in other units counts as read');
}

// ---------- rules added after the first real Gemini Nano run (tools/on-device-eval/RESULTS.md) ----------
{
  const show = f => f.items.map(i => B.line(i)).filter(Boolean).map(l => l.src);
  let r = B.finishFirst(raw([I('given', { name: 'm', value: 5, unit: 'kg' }), I('given', { name: 'h', value: 3, unit: 'm' }), I('formula', { name: 'PE', expr: 'm * h * 9.8' }), I('result', { expr: 'PE', unit: 'J' })]));
  ok(show(r.form).includes('PE := m_1 * h * (9.8 m/s^2)') && res(r.form).PE === '147 J', 'gravity written as a bare number gets its unit', [show(r.form), res(r.form)]);
  r = B.finishFirst(raw([I('given', { name: 'W', value: 100, unit: 'lb' }), I('formula', { name: 'm2', expr: 'W / 32.2' })]));
  ok(show(r.form).includes('m2 := W / (32.2 ft/s^2)'), 'and in ft/s^2 for 32.2', show(r.form));
  r = B.finishFirst(raw([I('given', { name: 'a', value: 9.81, unit: 'm' }), I('formula', { name: 'b2', expr: '2*a + 9.81 m' })]));
  ok(show(r.form).includes('b2 := 2*a + 9.81 m'), 'a number that already has a unit is left alone', show(r.form));
  r = B.finishFirst(raw([I('given', { name: 'w', value: 200, unit: 'mm' }), I('given', { name: 'h', value: 400, unit: 'mm' }), I('formula', { name: 'I', expr: 'b * h^3 / 12' }), I('result', { expr: 'I', unit: 'mm^4' })]));
  ok(show(r.form).includes('I := b * h^3 / 12') && /No value yet for b/.test(res(r.form).I), 'an undefined name stays undefined and iCalPad reports it (guessing which value it meant can be silently wrong)', [show(r.form), res(r.form)]);
  r = B.finishFirst(raw([I('given', { name: 'w', value: 200, unit: 'mm' }), I('given', { name: 'd', value: 5, unit: 'mm' }), I('formula', { name: 'A2', expr: 'b * h' })]));
  ok(show(r.form).includes('A2 := b * h'), 'but not when it is unclear', show(r.form));
  r = B.finishFirst(raw([I('given', { name: 'V', value: 12, unit: 'V' }), I('given', { name: 'R', value: 4, unit: 'Ω' }), I('formula', { name: 'Ic', expr: 'V / R' }), I('result', { expr: 'Ic', unit: 'A' })]));
  ok(show(r.form).includes('R := 4 ohm') && res(r.form).Ic === '3 amp', 'Ω and A are iCalPad\'s ohm and amp', [show(r.form), res(r.form)]);
  ok(B.normalizeUnits('a 220 ohms resistor at 5 volts, 2 amps, 60 watts, 4Ω') === 'a 220 ohm resistor at 5 V, 2 amp, 60 W, 4 ohm', 'electrical unit words', B.normalizeUnits('a 220 ohms resistor at 5 volts, 2 amps, 60 watts, 4Ω'));
  // "rename" after the model already renamed: the check is not doubled
  const renamed = BEAM.items.map(i => i.type === 'check' ? { ...i, expr: 'delta <= L_span/360' } : i.name === 'L' ? { ...i, name: 'L_span' } : i.expr ? { ...i, expr: i.expr.replace(/\bL\b/g, 'L_span') } : i);
  const f7 = follow(BEAM, renamed, 'Rename L to L_span');
  ok(f7.items.filter(i => i.type === 'check').length === 1 && lines(f7).includes('delta <= L_span/360'), 'rename: one check, not two', lines(f7));
  // "the load" names the value whose label says load
  const f9 = follow(BEAM, BEAM.items.map(i => i.name === 'w' ? { ...i, value: 24 } : i), 'Double the load');
  ok(value(f9, 'w') === 24, '"double the load": the model\'s change is kept', value(f9, 'w'));
  ok(value(follow(BEAM, BEAM.items, 'Double the load'), 'w') === 24, '"double the load": done by code when the model does not');
  const ksi = follow(BEAM, BEAM.items, 'Show M_max in kip*ft');
  ok(lines(ksi).includes('M_max = kip*ft') && lines(ksi).filter(l => /^M_max =/.test(l)).length === 1, '"show X in UNIT" sets the result line\'s unit, by code', lines(ksi));
  const noRes = follow({ ...BEAM, items: BEAM.items.filter(i => !(i.type === 'result' && i.expr === 'M_max')) }, BEAM.items.filter(i => !(i.type === 'result' && i.expr === 'M_max')), 'show the largest moment in kN*m');
  ok(lines(noRes).includes('M_max = kN*m'), 'and adds the result line when there is none (found by its label)', lines(noRes));
  ok(lines(follow(BEAM, BEAM.items, 'show M_max in furlongs')).includes('M_max = kN*m'), 'an unknown unit changes nothing');
  const vmid = follow(BEAM, [...BEAM.items, I('formula', { name: 'V_mid', expr: 'w*L/2', label: 'end shear' }), I('result', { expr: 'V_mid', unit: 'kN' })], 'Also show the end shear V = wL/2');
  ok(lines(vmid).includes('V := w*L/2') && lines(vmid).includes('V = kN'), 'a new formula gets the name the message gives it', lines(vmid));
  ok(lines(follow(BEAM, BEAM.items, 'Use E = 210 GPa')).includes('E := 210 GPa'), '"E = 210 GPa" is a value, not a new formula');
}

// ---------- units ----------
{
  ok(B.normalizeUnits('20 ft span, 2 kips/ft, 500 lbs, 72 kph, 30°, 5 feet, kN-m, 1.2 mm4') === '20 ft span, 2 kip/ft, 500 lb, 72 km/hr, 30 deg, 5 ft, kN*m, 1.2 mm^4', 'unit spellings mapped to iCalPad names', B.normalizeUnits('20 ft span, 2 kips/ft, 500 lbs, 72 kph, 30°, 5 feet, kN-m, 1.2 mm4'));
  const n = B.numbersIn('w = 12 kN/m over 3 bays, I = 8.0 x 10^7 mm^4, 6 in the middle');
  ok(n[0].unit === 'kN/m' && n[1].unit === '' && n[2].value === 8e7 && n[2].unit === 'mm^4' && n[3].unit === '', 'numbers and units read from a message', n);
}

// ---------- follow-ups: the guards ----------
{
  // the model changes a field it was not asked to change: code puts it back
  const f = follow(BEAM, BEAM.items.map(i => i.name === 'w' ? { ...i, value: 99 } : i.name === 'L' ? { ...i, value: 8 } : i), 'Make the span 8 m');
  ok(value(f, 'L') === 8 && value(f, 'w') === 12, 'keeps what the message does not mention', [value(f, 'L'), value(f, 'w')]);
  // the model blanks a value: never zero or empty by accident
  const z = follow(BEAM, BEAM.items.map(i => i.name === 'E' ? { ...i, value: 0, unit: '' } : i.name === 'L' ? { ...i, value: 7 } : i), 'span 7 m and use E as given');
  ok(value(z, 'E') === 200 && unit(z, 'E') === 'GPa', 'a value never becomes zero or empty by accident', [value(z, 'E'), unit(z, 'E')]);
  const z0 = follow(BEAM, BEAM.items.map(i => i.name === 'w' ? { ...i, value: 0 } : i), 'Set the load w to 0');
  ok(value(z0, 'w') === 0, 'unless the message asks for zero');
  // explicit values straight from the message, even if the model ignored them
  const e = follow(BEAM, BEAM.items, 'Make the load 20 kN/m');
  ok(value(e, 'w') === 20 && unit(e, 'w') === 'kN/m', 'explicit value with a unit, matched by its unit (only one kN/m value)', value(e, 'w'));
  const e2 = follow(BEAM, BEAM.items, 'set L to 25 ft and E = 29000 ksi');
  ok(value(e2, 'L') === 25 && unit(e2, 'L') === 'ft' && value(e2, 'E') === 29000 && unit(e2, 'E') === 'ksi', 'two explicit values, matched by name, in US units', [value(e2, 'L'), unit(e2, 'L'), value(e2, 'E'), unit(e2, 'E')]);
  const e3 = follow(BEAM, BEAM.items, 'w = 15');
  ok(value(e3, 'w') === 15 && unit(e3, 'w') === 'kN/m', 'a number without a unit keeps the unit');
  const e4 = follow(BEAM, BEAM.items, 'Double the span');
  ok(value(e4, 'L') === 12, '"double the span"');
  // remove and rename
  const r = follow(BEAM, BEAM.items, 'Remove the deflection check');
  ok(!r.items.some(i => i.type === 'check') && r.items.some(i => i.name === 'delta'), 'remove: the check goes, the rest stays', lines(r));
  const r2 = follow(BEAM, BEAM.items.filter(i => i.name !== 'E'), 'Make the span 7 m');
  ok(value(r2, 'E') === 200, 'an item the model dropped without being asked comes back');
  const rn = follow(BEAM, BEAM.items, 'Rename delta to delta_mid');
  ok(lines(rn).includes('delta_mid := 5*w*L^4/(384*E*I)') && lines(rn).includes('delta_mid = mm') && lines(rn).includes('delta_mid <= L/360'), 'rename updates every line', lines(rn));
  // a new item the message asks for is kept; one it does not ask for is not
  const add = follow(BEAM, [...BEAM.items, I('formula', { name: 'V', expr: 'w*L/2', label: 'end shear' }), I('result', { expr: 'V', unit: 'kN' })], 'Also show the end shear V');
  ok(lines(add).includes('V := w*L/2') && lines(add).includes('V = kN'), 'added when asked', lines(add));
  const noAdd = follow(BEAM, [...BEAM.items, I('given', { name: 'k', value: 5, unit: '' })], 'Make the span 7 m');
  ok(!noAdd.items.some(i => i.name === 'k'), 'an item nobody asked for is not added');
  // a name the model changes without "rename" stays
  const nm = follow(BEAM, BEAM.items.map(i => i.name === 'L' ? { ...i, name: 'span', value: 9 } : i), 'Make the span 9 m');
  ok(value(nm, 'L') === 9 && !nm.items.some(i => i.name === 'span'), 'names change only through "rename"', lines(nm));
  // result units
  const u = follow(BEAM, BEAM.items.map(i => i.type === 'result' && i.expr === 'M_max' ? { ...i, unit: 'kip*ft' } : i), 'Show M_max in kip*ft');
  ok(lines(u).includes('M_max = kip*ft') && !lines(u).includes('M_max = kN*m'), 'a result shown in other units', lines(u));
  ok(res(u)['M_max'] === '39.8284 kip*ft', 'and iCalPad converts', res(u));
  // the model returns nothing useful
  ok(B.finishCorrection(BEAM, 'garbage', 'make it 7 m') === null, 'invalid JSON is reported, not built');
  ok(B.finishCorrection(BEAM, raw(BEAM.items, 'not_supported'), 'plot the deflection').form.kind === 'not_supported', 'an out-of-scope follow-up');
}

// ---------- reported by the independent tester (each was reproduced first) ----------
{
  const L = f => { const i = f.items.find(i => i.type === 'given' && i.name === 'L'); return i ? `${i.value} ${i.unit}` : '-'; };
  const W = f => { const i = f.items.find(i => i.type === 'given' && i.name === 'w'); return i ? `${i.value} ${i.unit}` : '-'; };
  const Eg = f => { const i = f.items.find(i => i.type === 'given' && i.name === 'E'); return i ? `${i.value} ${i.unit}` : '-'; };
  const withL = (v, u = 'm') => BEAM.items.map(i => i.name === 'L' ? { ...i, value: v, unit: u } : i);
  ok(L(follow(BEAM, withL(8), 'Increase the span by 2 m')) === '8 m' && L(follow(BEAM, BEAM.items, 'Increase the span by 2 m')) === '8 m', '"increase … by 2 m" adds 2 m (and keeps a right answer)');
  ok(L(follow(BEAM, BEAM.items, 'Make the span 2 m longer')) === '8 m' && W(follow(BEAM, BEAM.items, 'Reduce the load by 2 kN/m')) === '10 kN/m', '"2 m longer", "reduce … by"');
  ok(L(follow(BEAM, BEAM.items, 'Make the span 500 mm longer')) === '6.5 m', 'a relative change in other units is converted');
  ok(L(follow(BEAM, withL(1200, 'mm'), 'Set L to 1,200 mm')) === '1200 mm' && Eg(follow(BEAM, BEAM.items, 'Set E to 200,000 MPa')) === '200000 MPa', 'thousands separators');
  ok(L(follow(BEAM, BEAM.items, 'Use a 20 mm deflection limit instead')) === '6 m' && L(follow(BEAM, BEAM.items, 'Now also show the stress at 150 mm from the neutral axis')) === '6 m', 'a number meant for something else does not overwrite the only length');
  ok(L(follow(BEAM, BEAM.items, 'Change the heading to "Beam 2"')) === '6 m', 'quoted words are not inches');
  const hd = follow(BEAM, BEAM.items, 'Halve the load and double E');
  ok(W(hd) === '6 kN/m' && Eg(hd) === '400 GPa', 'two verbs, each on its own value');
  const rl = follow(BEAM, BEAM.items, 'remove L, then set w to 9 kN/m');
  ok(L(rl) === '-' && W(rl) === '9 kN/m', '"remove" stops at the end of its clause');
  const ex = follow(BEAM, BEAM.items, 'Get rid of everything except w');
  ok(W(ex) === '12 kN/m' && L(ex) === '6 m', '"everything except w" is not done by code (and never removes w)');
  ok(L(follow(BEAM, BEAM.items, 'Change L from 6 m to 7 m')) === '7 m', '"from 6 m to 7 m"');
  ok(L(follow(BEAM, BEAM.items, 'L should be 20 ft 6 in')) === '246 in', 'feet and inches');
  const tio = follow(BEAM, BEAM.items, 'Take out I and E');
  ok(!tio.items.some(i => i.name === 'I' || i.name === 'E'), '"take out I and E" removes both');
  ok(L(follow(BEAM, withL(8, 'meterz'), 'make L 8 m')) === '8 m', 'the model writes a unit iCalPad does not know: the value from the message is used');
  const rn = BEAM.items.map(i => i.name === 'L' ? { ...i, name: 'L_span', value: 5 } : i.expr ? { ...i, expr: i.expr.replace(/\bL\b/g, 'L_span') } : i);
  const rf = follow(BEAM, rn, 'set the span to 5 m and show the largest moment in kip*ft');
  ok(lines(rf).includes('M_max := w*L^2/8') && lines(rf).filter(l => /<=/.test(l)).length === 1 && L(rf) === '5 m' && lines(rf).includes('M_max = kip*ft'), 'a rename the model made on its own does not leak into formulas or double the check', lines(rf));
  ok(L(follow(BEAM, BEAM.items, 'rename L to sin')) === '6 m', 'never renamed to a function name');
  const pi = B.finishFirst(raw([I('given', { name: 'pi', value: 3, unit: '' }), I('given', { name: 'r', value: 2, unit: 'm' }), I('formula', { name: 'A', expr: 'pi*r^2' })]));
  ok(lines(pi.form).includes('pi_1 := 3') && /function or constant/.test(pi.notes.join(' ')), 'a given named pi is renamed', [lines(pi.form), pi.notes]);
  const many = B.finishFirst(raw(Array.from({ length: 60 }, (_, k) => I('given', { name: 'a' + k, value: k, unit: 'm' }))));
  ok(many.form.items.length === 40 && /only the first 40 were used/.test(many.notes.join(' ')), 'more than 40 lines: the reply says only the first 40 were used');
  const long = B.finishFirst(raw([I('given', { name: 'a', value: 1, unit: 'm' }), I('formula', { name: 'b', expr: 'a + '.repeat(120) + 'a' })]));
  ok(!long.form.items.some(i => i.name === 'b') && long.dropped.some(d => d.item.name === 'b'), 'a formula too long to keep is left out with a reason, not cut');
}

// ---------- second round of the tester's findings ----------
{
  const G = (f, n) => { const i = f.items.find(i => i.type === 'given' && i.name === n); return i ? `${i.value} ${i.unit}` : '-'; };
  const mod = (n, v, u) => BEAM.items.map(i => i.name === n ? { ...i, value: v, unit: u || i.unit } : i);
  ok(G(follow(BEAM, mod('w', 18), 'Increase the load by 50%'), 'w') === '18 kN/m' && G(follow(BEAM, BEAM.items, 'Increase the load by 50 percent'), 'w') === '18 kN/m', 'percent: 50 % more (and a right answer is kept)');
  ok(G(follow(BEAM, mod('E', 180), 'Lower E by 10%'), 'E') === '180 GPa', 'percent: 10 % less');
  ok(G(follow(BEAM, mod('L', 8), 'Add 2 m to the span'), 'L') === '8 m' && G(follow(BEAM, BEAM.items, 'Subtract 1 m from the span'), 'L') === '5 m', '"add 2 m to", "subtract 1 m from"');
  ok(G(follow(BEAM, mod('L', 12), 'Increase L by a factor of 2'), 'L') === '12 m', '"by a factor of 2"');
  ok(G(follow(BEAM, mod('L', 1200000, 'mm'), 'Set L to 1,200,000 mm'), 'L') === '1200000 mm', 'two thousands separators');
  ok(G(follow(BEAM, mod('L', 4.5), 'Set L to 4,5 m'), 'L') === '4.5 m' && G(follow(BEAM, BEAM.items, 'Set w to 12, L to 7 m'), 'L') === '7 m', 'a decimal comma, but not a comma between values');
  ok(G(follow(BEAM, BEAM.items, 'Make it 2 m longer'), 'L') === '8 m' && G(follow(BEAM, BEAM.items, 'Make the beam 2 m longer'), 'L') === '8 m', '"make it / the beam 2 m longer" with one length');
  const gm = B.finishFirst(raw([I('given', { name: 'm_s', value: 500, unit: 'g' })]));
  ok(lines(gm.form).includes('m_s := 500 gm') && B.normalizeUnits('a 500 g mass') === 'a 500 gm mass', 'g written by the model or the user is grams (gm); iCalPad\'s g is gravity', lines(gm.form));
  const stuck = B.finishFirst(raw(BEAM.items), { hidden: new Set(['m', 'mm', 'cm', 'km']) });
  ok(/Check the lines with m/.test(stuck.notes.join(' ')), 'a hidden unit with no free alternative is reported, not silent', stuck.notes);
  const sin = B.finishCorrection(BEAM, raw(BEAM.items), 'rename L to sin');
  ok(/sin is a function, constant or unit/.test(sin.notes.join(' ')), 'the reason a rename was refused is kept for the reply');
  const h = follow(BEAM, BEAM.items, 'Change the heading to "Beam 2"');
  ok(h.items[0].type === 'heading' && h.items[0].text === 'Beam 2' && G(h, 'L') === '6 m', 'the heading can be changed');
}

// ---------- found on the real Gemini Nano, held-out set B (after it was measured) ----------
{
  const conv = B.finishFirst(raw([I('given', { name: 'v', value: 60, unit: 'mi/hr' }), I('formula', { name: 'v', expr: 'v * 1609.34 / 3600' }), I('result', { expr: 'v', unit: 'm/s' })]));
  ok(lines(conv.form).includes('v := 60 mi/hr') && res(conv.form).v === '26.8224 m/s' && conv.dropped.some(d => /from itself/.test(d.reason)), 'a value computed from itself is left out, so the input stays and iCalPad converts', [lines(conv.form), res(conv.form)]);
  const ff = B.finishFirst(raw([I('given', { name: 'F', value: 15, unit: 'kN' }), I('formula', { name: 'F', expr: 'F' }), I('given', { name: 'A', value: 100, unit: 'mm^2' }), I('formula', { name: 's1', expr: 'F/A' })]));
  ok(lines(ff.form).includes('F := 15 kN'), '"F := F" does not remove the given F', lines(ff.form));
}

// ---------- found in the live run on the real Gemini Nano (after release testing) ----------
{
  const cur = form([I('given', { name: 'w', value: 20, unit: 'kN/m', label: 'distributed load' }), I('given', { name: 'L', value: 6, unit: 'm', label: 'beam length' }), I('formula', { name: 'M', expr: 'w * L^2 / 8', label: 'bending moment' }), I('result', { expr: 'M', unit: 'kip*ft' })]);
  const v = B.finishCorrection(cur, raw([...cur.items, I('given', { name: 'V', value: 2, unit: 'kN', label: 'shear force at end' })]), 'Also find the end shear V = wL/2');
  ok(lines(v.form).includes('V := w*L/2') && lines(v.form).includes('V =') && res(v.form).V === '60 kN', '"V = wL/2": the formula in the message is used, even when the model wrote V as a given of 2 kN', [lines(v.form), res(v.form)]);
  const v2 = B.finishCorrection(cur, raw([...cur.items, I('formula', { name: 'V_end', expr: 'w*L/2' }), I('result', { expr: 'V_end', unit: 'kN' })]), 'Also find the end shear V = wL/2');
  ok(lines(v2.form).includes('V := w*L/2') && lines(v2.form).includes('V = kN') && !lines(v2.form).some(l => /V_end/.test(l)), 'and the model\'s own name for it is replaced', lines(v2.form));
  ok(lines(B.finishCorrection(cur, raw(cur.items), 'Use L = 7 m').form).includes('L := 7 m'), '"L = 7 m" is still a value');
  const moved = { ...cur, items: cur.items.map(i => i.type === 'result' ? { ...i, unit: '' } : i) };
  ok(B.changes(moved, cur).join() === 'M: shown in kip·ft', 'a result shown in another unit reads as one change', B.changes(moved, cur));
  ok(B.normalizeUnits('2 N.m, 4 Nm, 5 kN mm, 6 kip-in, 3 in kip') === '2 N*m, 4 N*m, 5 kN*mm, 6 kip*in, 3 in kip', 'more moment units, and "in kip" stays words', B.normalizeUnits('2 N.m, 4 Nm, 5 kN mm, 6 kip-in, 3 in kip'));
}

// ---------- a variable on the page hides a unit (the start page has m := 1200 kg) ----------
{
  const r = B.finishFirst(raw(BEAM.items), { hidden: new Set(['m']) });
  const src = lines(r.form);
  ok(src.includes('L := 6000 mm') && src.includes('w := 0.012 kN/mm') && !src.some(l => /(?<![A-Za-z])m(?![A-Za-z])/.test(l.replace(/^[^=]*:=/, '').replace(/\bmm\b/g, ''))), 'lengths are written in mm when m is a variable on the page', src);
  const regs = [{ id: 'p', type: 'math', src: 'm := 1200 kg' }, ...r.form.items.map((it, k) => ({ id: 'b' + k, ...B.line(it) })).filter(x => x.type === 'math')];
  const out = Core.evalDoc(regs).results, val = id => (out.get(id) || {}).text;
  const iM = regs.find(x => x.src === 'M_max = kN*mm'), iD = regs.find(x => x.src === 'delta = mm');
  ok(iM && val(iM.id) === '54000 kN*mm' && iD && val(iD.id) === '12.66 mm', 'and iCalPad computes the same results below m := 1200 kg', [iM && val(iM.id), iD && val(iD.id)]);
  ok(/m is a variable on this page/.test(r.notes.join(' ')), 'the reply says why');
  const g2 = B.finishFirst(raw([I('given', { name: 't', value: 30, unit: 's' }), I('formula', { name: 'd', expr: '2*t*(9.8 m/s^2)' })]), { hidden: new Set(['s']) });
  ok(lines(g2.form).includes('t := 30 sec') && lines(g2.form).includes('d := 2*t*(9.8 m/sec^2)'), 'units written inside formulas are changed too', lines(g2.form));
  const fc = B.finishCorrection(BEAM, raw(BEAM.items.map(i => i.name === 'L' ? { ...i, value: 8 } : i)), 'Make the span 8 m', { hidden: new Set(['m']) });
  ok(lines(fc.form).includes('L := 8000 mm'), 'follow-ups too', lines(fc.form));
}

// ---------- the change list ----------
{
  const after = JSON.parse(JSON.stringify(BEAM)); after.items[0].value = 20; after.items.push(I('given', { name: 'P', value: 10, unit: 'kN' })); after.items = after.items.filter(i => i.type !== 'check');
  const c = B.changes(BEAM, after);
  ok(c.includes('w: 12 kN/m → 20 kN/m') && c.includes('Added: P = 10 kN') && c.includes('Removed: check delta <= L/360'), 'changes in words', c);
  const g1 = form([I('given', { name: 'g', value: 9.81, unit: 'm/s^2' })]), g2 = form([I('given', { name: 'g', value: 9.80665, unit: 'm/s^2' })]);
  ok(B.changes(g1, g2)[0] === 'g: 9.81 m/s² → 9.80665 m/s²', 'the example from the brief', B.changes(g1, g2));
  const rn = form([I('given', { name: 'h', value: 3, unit: 'm' })]), rn2 = form([I('given', { name: 'h0', value: 3, unit: 'm' })]);
  ok(B.changes(rn, rn2).join() === 'Renamed h to h0', 'a rename is one line', B.changes(rn, rn2));
  ok(B.changes(BEAM, BEAM).length === 0, 'no change, no lines');
}

// ---------- new request or change ----------
{
  const t = (s, img = false, f = BEAM) => B.isNewRequest(s, img, f);
  ok(t('Make a worksheet for the area of a 300 mm by 500 mm rectangle') && t('Build a projectile calculation') && t('Create a heat loss calculation for a wall'), '"make / build / create a" + noun is new');
  ok(!t('Make the load 20 kN') && !t('make it 8 m') && !t('Make a change: L is 7 m') && !t('set w to 20 kN/m'), 'changes stay changes');
  ok(t('anything', true), 'a new picture is a new request');
  ok(t('Make the load 20 kN', false, null), 'with nothing built yet, everything is new');
  ok(t('Solve x^2 - 5x + 6 = 0') && !t('Solve for the deflection delta again'), 'solve: new unless it names what is on the page');
  ok(t('another one with a 10 m span') && t('new worksheet please'), '"another", "new worksheet"');
  // reported by the independent tester: these are about the worksheet already there
  for (const m of ['Find the end shear too', 'Calculate the reactions', 'What is the reaction at A?', 'Do a check of the deflection against L/240', 'Make a longer span of 10 m', 'Make a deflection check against L/240'])
    ok(!t(m), 'a change, not a new worksheet: ' + m);
  ok(t('Find the area of a circle with r = 5 cm') && t('Make a worksheet for the area of a circle with r = 5 cm'), 'a new problem with its own values, sharing only a word ("area") with a label, is new');
}

// ---------- reading the worksheet back (hand edits, reload) ----------
{
  const regs = [
    { id: 'a', type: 'text', src: '## Beam check' }, { id: 'b', type: 'math', src: 'w := 15 kN/m', al: 'uniform load' }, { id: 'c', type: 'math', src: 'L := 6 m' },
    { id: 'd', type: 'math', src: 'M := w*L^2/8' }, { id: 'e', type: 'math', src: 'M = kN*m' }, { id: 'f', type: 'math', src: 'M <= 100 kN*m' }, { id: 'g', type: 'math', src: 'solve(x^2 - 4 = 0, x) ->' },
    { id: 'h', type: 'plot', exprs: 'x' }, { id: 'i', type: 'math', src: 'w*(' },
  ];
  const items = B.fromBlocks(regs);
  ok(items.map(i => i.type).join() === 'heading,given,given,formula,result,check,solve,raw,raw', 'every block read back', items.map(i => i.type));
  ok(items[1].value === 15 && items[1].unit === 'kN/m' && items[1].label === 'uniform load' && items[3].expr === 'w*L^2/8' && items[4].unit === 'kN*m' && items[6].name === 'x', 'values, units, labels and formulas read back', items.slice(1, 7));
  const f = { kind: 'worksheet', title: '', items };
  ok(!/"raw"/.test(B.forModel(f)) && /"w"/.test(B.correctionPrompt(f, 'make w 20 kN/m')), 'the model sees the form without blocks it cannot change');
}

// ---------- out of scope ----------
{
  ok(B.outOfScope('Plot the deflection along the beam') && B.outOfScope('Write python code for this') && B.outOfScope('design the reinforcement of the footing'), 'out-of-scope requests');
  ok(!B.outOfScope('Find the stopping distance') && !B.outOfScope('Make a worksheet for the area of a rectangle'), 'calculations are in scope');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
