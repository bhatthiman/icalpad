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

// ---------- units ----------
{
  ok(B.normalizeUnits('20 ft span, 2 kips/ft, 500 lbs, 72 kph, 30°, 5 feet, kN-m, 1.2 mm4') === '20 ft span, 2 kip/ft, 500 lb, 72 km/hr, 30 deg, 5 ft, kN*m, 1.2 mm^4', 'unit spellings mapped to iCalPad names', B.normalizeUnits('20 ft span, 2 kips/ft, 500 lbs, 72 kph, 30°, 5 feet, kN-m, 1.2 mm4'));
  const n = B.numbersIn('w = 12 kN/m over 3 bays, I = 8.0 x 10^7 mm^4, 6 in the middle');
  ok(n[0].unit === 'kN/m' && n[1].unit === '' && n[2].value === 8e7 && n[2].unit === 'mm^4' && n[3].unit === '', 'numbers and units read from a message', n);
}

// ---------- follow-ups: the guards ----------
const follow = (cur, items, msg) => B.finishCorrection(cur, raw(items), msg).form;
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
  ok(t('Make a worksheet for the area of a 300 mm by 500 mm rectangle') && t('Build a projectile calculation') && t('Create a table of beam loads'), '"make / build / create a" + noun is new');
  ok(!t('Make the load 20 kN') && !t('make it 8 m') && !t('Make a change: L is 7 m') && !t('set w to 20 kN/m'), 'changes stay changes');
  ok(t('anything', true), 'a new picture is a new request');
  ok(t('Make the load 20 kN', false, null), 'with nothing built yet, everything is new');
  ok(t('Solve x^2 - 5x + 6 = 0') && !t('Solve for the deflection delta again'), 'solve: new unless it names what is on the page');
  ok(t('another one with a 10 m span') && t('new worksheet please'), '"another", "new worksheet"');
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
