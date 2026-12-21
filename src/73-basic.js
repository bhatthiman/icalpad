/* ================= iCalPad assistant: the basic mode, for a small model on this computer =================
   Gemini Nano (built into desktop Chrome) cannot drive the tool loop Claude uses. It gets one narrow task
   instead: fill a short JSON form that lists the worksheet's items (inputs, formulas, results to show,
   equations to solve, checks). Code does the rest: it checks every item with iCalPad's own parser, writes the
   items to the worksheet, and iCalPad computes every result. The model never states a computed number.

   Follow-up messages change what was built. The model returns the whole form again; code then keeps what
   the message does not mention, never lets a value become empty or zero by accident, and reads explicit
   values ("make w 25 kN/m", "remove h", "rename v to v0") straight from the message.

   Pure functions over plain objects: no DOM. Runs in the browser and in Node (tests). Uses the engine's
   global `Core` only to parse lines and units, never to change the page. */
const Basic = (() => {
'use strict';

const TYPES = ['heading', 'text', 'given', 'formula', 'result', 'solve', 'check'];
const MAX_ITEMS = 40;

/* The form as a JSON Schema. Chrome's Prompt API takes it as responseConstraint, so the answer always parses.
   Every item has every field (a flat object is what small models fill most reliably); unused fields are "" or 0. */
const SCHEMA = {
  type: 'object', additionalProperties: false,
  properties: {
    kind: { type: 'string', enum: ['worksheet', 'not_supported'] },
    title: { type: 'string', description: 'A short title for the worksheet.' },
    items: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false,
        properties: {
          type: { type: 'string', enum: TYPES },
          name: { type: 'string', description: 'given and formula: the symbol, such as w or M_max. solve: the unknown. Otherwise "".' },
          value: { type: 'number', description: 'given: the number exactly as written. Otherwise 0.' },
          unit: { type: 'string', description: 'given: the unit of the value. result: the unit to show the result in, or "". Otherwise "".' },
          expr: { type: 'string', description: 'formula: the formula. result: the name or formula to show. solve: the equation with "=". check: the comparison. Otherwise "".' },
          text: { type: 'string', description: 'heading and text: the words. Otherwise "".' },
          label: { type: 'string', description: 'given and formula: what it is, in a few words. Otherwise "".' },
        },
        required: ['type', 'name', 'value', 'unit', 'expr', 'text', 'label'],
      },
    },
  },
  required: ['kind', 'title', 'items'],
};

/* The instructions Gemini Nano sees first. Short rules, one topic per block. No worked examples with numbers:
   a small model copies their numbers into its answers (seen in Nodal's test). */
const INSTRUCTIONS = `You turn a request, or a photo of handwritten work, into a worksheet for iCalPad, a calculator that does all the math itself. Answer only with the form.

YOUR JOB. Write the inputs and the formulas, in calculation order. Never calculate anything yourself and never write a result as a number. iCalPad computes every result.

ITEMS.
given: an input value. name is a short symbol, value is the number exactly as written, unit is its unit, label says what it is in a few words.
formula: a quantity computed from items above it. name is the symbol, expr is the formula, label says what it is.
result: something to show. expr is a name or a formula. unit is the unit to show it in, or "" to let iCalPad choose.
solve: an equation to solve. expr is the equation with "=", name is the unknown.
check: a comparison, such as a value against a limit, in expr with <=, >=, < or >.
heading: a short title in text. text: one short sentence in text, only if it helps, never with a number you computed.

NAMES. Letters, digits and underscore, starting with a letter. Keep the symbols the user wrote. Write Greek letters as words: delta, theta, sigma, phi, rho, omega. A subscript goes after an underscore.

FORMULAS. Write them like a calculator: * multiply, / divide, ^ power, sqrt(x), sin, cos, tan, ln, log, exp, pi. Angles in deg. Use only names defined above.

UNITS. Copy the units as written: m, mm, cm, km, ft, in, kN, N, kip, lbf, lb, kN/m, kip/ft, kN*m, kip*ft, Pa, kPa, MPa, GPa, psi, ksi, s, min, hr, km/hr, m/s, m/s^2, kg, deg. Powers with ^, products with *. A plain number has unit "".

WHAT TO SHOW. Add a result for every quantity the request asks for. When the request compares with a limit, add a check. When it asks to solve an equation, add a solve.

MISSING VALUES. If a formula needs a value the request does not give, such as gravity, add it as a given with its usual value.

PHOTOS. Read every value, formula and unit written on the page. Write each formula as an item, even if the page also shows its answer.

NOT SUPPORTED. kind is not_supported for anything that is not a calculation: plots, drawings, essays, code, translations, opinions, and building or design work that needs more than formulas.

Fields an item does not use are "" or 0.`;

// ---------- small helpers ----------
const clone = x => JSON.parse(JSON.stringify(x));
const str = x => (typeof x === 'string' ? x : x == null ? '' : String(x)).replace(/[\u0000-\u001f]+/g, ' ').trim();
const fmt = (x, sig = 6) => {
  if (!Number.isFinite(x)) return String(x);
  if (x === 0) return '0';
  const a = Math.abs(x);
  if (a >= 1e7 || a < 1e-4) return x.toExponential(Math.max(0, sig - 1)).replace(/\.?0+e/, 'e').replace('e+', 'e');
  return String(Number(x.toPrecision(sig)));
};
const GREEK = { α: 'alpha', β: 'beta', γ: 'gamma', δ: 'delta', ε: 'epsilon', ζ: 'zeta', η: 'eta', θ: 'theta', ι: 'iota', κ: 'kappa', λ: 'lambda', μ: 'mu', ν: 'nu', ξ: 'xi', π: 'pi', ρ: 'rho', σ: 'sigma', τ: 'tau', υ: 'upsilon', φ: 'phi', ϕ: 'phi', χ: 'chi', ψ: 'psi', ω: 'omega', Γ: 'Gamma', Δ: 'Delta', Θ: 'Theta', Λ: 'Lambda', Ξ: 'Xi', Π: 'Pi', Σ: 'Sigma', Φ: 'Phi', Ψ: 'Psi', Ω: 'Omega' };
const SUP = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-' };
const SUB = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9' };
/* Unit names this app knows; a variable with one of these names would hide the unit in later lines. */
const unitNames = () => new Set(Object.keys(Core.UNITS).concat(['deg']));
const isUnit = u => { try { if (!u) return false; Core.unitInfo(u); return true; } catch (e) { return false; } };
const dims = u => { try { return Core.unitInfo(u).d.join(','); } catch (e) { return null; } };

// ---------- units in the user's message ----------
/* Spellings people use, mapped to iCalPad's unit names. Applied to the message before the model reads it,
   so the model copies units iCalPad knows; iCalPad converts between units itself, so nothing is converted here. */
const ALIASES = [
  [/\b(?:kips)\b/g, 'kip'], [/\b(?:lbs|pounds?)\b/g, 'lb'], [/\bkip[- ]?ft\b|\bft[- ]?kips?\b|\bk[- ]ft\b/g, 'kip*ft'], [/\blb[- ]?ft\b|\bft[- ]?lbs?\b/g, 'lbf*ft'],
  [/\bkN[- ·.]?m\b(?!\/|\^)/g, 'kN*m'], [/\bN[- ·]m\b/g, 'N*m'], [/\bmph\b/g, 'mi/hr'], [/\b(?:kph|km\/h|kmh)\b/g, 'km/hr'], [/\bm\/h\b/g, 'm/hr'],
  [/\b(?:secs?|seconds?)\b/g, 's'], [/\b(?:hrs|hours?)\b/g, 'hr'], [/\b(?:mins|minutes?)\b/g, 'min'], [/(\d)\s*°(?![CF])/g, '$1 deg'], [/\bdegrees?\b(?!\s*[CF]\b)/g, 'deg'],
  [/\b(?:feet|foot)\b/g, 'ft'], [/\binch(?:es)?\b/g, 'in'], [/(\d)\s*'(?![\w'])/g, '$1 ft'], [/(\d)\s*"(?!\w)/g, '$1 in'],
  [/\b(m|mm|cm|in|ft)([234])\b/g, '$1^$2'], [/\b(m|mm|cm|in|ft)([²³⁴])/g, (m, u, s) => u + '^' + SUP[s]], [/\b(m|ft)\/s(?:2|²)\b/g, '$1/s^2'],
  [/\bkN\/m(?:2|²)\b/g, 'kN/m^2'], [/\bN\/mm(?:2|²)\b/g, 'N/mm^2'], [/\bkgs\b/g, 'kg'], [/\btonnes\b/g, 'tonne'],
];
function normalizeUnits(text) {
  let t = String(text || '');
  for (const [re, to] of ALIASES) t = t.replace(re, to);
  return t;
}
/* Numbers with a unit in a message: [{ value, unit, at, end }]. A unit iCalPad does not know is left out (unit ''). */
const NUM_RE = /(?<![\w.])(-?\d+(?:\.\d+)?(?:\s*(?:[eE][+-]?\d+|[x×]\s*10\^?\(?[+-]?\d+\)?))?)(?:\s*((?:[A-Za-zµ][A-Za-z0-9µ]*)(?:\s*[*\/^·]\s*[A-Za-z0-9µ]+)*))?/g;
function numbersIn(text) {
  const out = [];
  for (const m of String(text).matchAll(NUM_RE)) {
    let v = m[1].replace(/\s+/g, ''), unit = (m[2] || '').replace(/·/g, '*').replace(/\s+/g, '');
    const sci = v.match(/^(-?[\d.]+)[x×]10\^?\(?([+-]?\d+)\)?$/); if (sci) v = sci[1] + 'e' + sci[2];
    let value = Number(v); if (!Number.isFinite(value)) continue;
    // Shorten the unit until iCalPad knows it ("20 kN/m load" -> "kN/m"; "3 bays" -> no unit).
    while (unit && !isUnit(unit)) { const cut = unit.replace(/(?:[*\/^][A-Za-z0-9µ]+|[A-Za-z0-9µ])$/, ''); unit = cut === unit ? '' : cut; }
    if (unit && /^(in|s|g|m|N|J|K|V|W)$/.test(unit) && /^\s*[a-z]/.test(text.slice(m.index + m[0].length)) && unit === 'in') unit = '';   // "3 in the …" is not inches
    out.push({ value, unit, at: m.index, end: m.index + m[0].length, raw: m[0] });
  }
  return out;
}

// ---------- reading the model's answer ----------
function normName(n) {
  let s = str(n).replace(/[α-ωϑϕΓ-Ω]/g, c => GREEK[c] || c);
  s = s.replace(/[₀-₉]/g, c => '_' + SUB[c]).replace(/__+/g, '_').replace(/[’`]/g, "'");
  s = s.replace(/\s+/g, '_').replace(/[^A-Za-z0-9_']/g, '').replace(/^[^A-Za-z]+/, '').replace(/_+$/, '');
  return s.slice(0, 40);
}
function normUnit(u) {
  let s = normalizeUnits(str(u)).replace(/·|×/g, '*').replace(/[²³⁴]/g, c => '^' + SUP[c]).replace(/\s*([*\/^])\s*/g, '$1').replace(/\s+/g, '*');
  if (s === '1' || s === '-' || /^none$/i.test(s)) s = '';
  return s;
}
function normExpr(e) {
  let s = str(e);
  if (/\\[a-zA-Z]/.test(s)) { try { s = Core.latexToSrc(s); } catch (x) { /* keep */ } }
  s = s.replace(/[×·∙⋅]/g, '*').replace(/÷/g, '/').replace(/[−–—]/g, '-').replace(/≤/g, '<=').replace(/≥/g, '>=').replace(/≠/g, '!=')
    .replace(/√\s*\(/g, 'sqrt(').replace(/√\s*([A-Za-z0-9_.]+)/g, 'sqrt($1)').replace(/π/g, 'pi')
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g, m => '^' + (m.length > 1 ? '(' + [...m].map(c => SUP[c]).join('') + ')' : SUP[m]))
    .replace(/[₀-₉]+/g, m => '_' + [...m].map(c => SUB[c]).join(''))
    .replace(/[α-ωϑϕΓ-Ω]/g, c => GREEK[c] || c).replace(/\*\*/g, '^');
  return normalizeUnits(s).replace(/\s+/g, ' ').trim().slice(0, 300);
}
/** Parse a model's answer: the JSON object, or null. */
function parseAnswer(text) {
  try {
    const t = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
    const o = JSON.parse(t);
    return o && typeof o === 'object' && !Array.isArray(o) ? o : null;
  } catch (e) { return null; }
}
/** A complete, normalized form: every item has every field, of the right type. */
function complete(o) {
  o = o && typeof o === 'object' ? o : {};
  const items = (Array.isArray(o.items) ? o.items : []).filter(i => i && typeof i === 'object' && TYPES.includes(i.type)).slice(0, MAX_ITEMS).map(i => {
    const it = { type: i.type, name: '', value: 0, unit: '', expr: '', text: '', label: str(i.label).slice(0, 80) };
    if (i.type === 'heading' || i.type === 'text') it.text = str(i.text || i.expr || i.name).slice(0, 300);
    if (i.type === 'given') { it.name = normName(i.name); it.value = typeof i.value === 'number' ? i.value : Number(i.value); it.unit = normUnit(i.unit); if (!Number.isFinite(it.value)) it.value = NaN; }
    if (i.type === 'formula') { it.name = normName(i.name); it.expr = normExpr(i.expr); }
    if (i.type === 'result') { it.expr = normExpr(i.expr || i.name); it.unit = normUnit(i.unit); }
    if (i.type === 'solve') { it.expr = normExpr(i.expr); it.name = normName(i.name); }
    if (i.type === 'check') it.expr = normExpr(i.expr);
    return it;
  });
  return { kind: o.kind === 'not_supported' ? 'not_supported' : 'worksheet', title: str(o.title).slice(0, 120), items };
}

// ---------- items to worksheet lines ----------
/** The worksheet line for one item: { type: 'math' | 'text', src }. */
function line(it) {
  switch (it.type) {
    case 'heading': return { type: 'text', src: '## ' + it.text.replace(/^#+\s*/, '') };
    case 'text': return { type: 'text', src: it.text.replace(/^#+\s*/, '') };
    case 'given': return { type: 'math', src: `${it.name} := ${fmt(it.value, 12)}${it.unit ? ' ' + it.unit : ''}` };
    case 'formula': return { type: 'math', src: `${it.name} := ${it.expr}` };
    case 'result': return { type: 'math', src: `${it.expr} =${it.unit ? ' ' + it.unit : ''}` };
    case 'solve': return { type: 'math', src: `solve(${it.expr}, ${it.name}) ->` };
    case 'check': return { type: 'math', src: it.expr };
  }
  return null;
}
const key = it => it.type === 'given' || it.type === 'formula' ? 'v:' + it.name : it.type === 'result' ? 'r:' + it.expr + '|' + it.unit : it.type === 'solve' ? 's:' + it.expr + '|' + it.name : it.type === 'check' ? 'c:' + it.expr : (it.type === 'heading' ? 'h:' : 't:') + it.text;
const NAME_RE = /[A-Za-z_][A-Za-z0-9_']*/g;
const idents = s => (String(s).match(NAME_RE) || []);
/* Is the name at this place of a formula a unit written after a number ("6 m/s^2", "2.5 kN*m"), rather than a variable? */
const LITERAL_UNIT = /(?:^|[^A-Za-z0-9_.])\d+(?:\.\d+)?(?:e[+-]?\d+)?\s*(?:[A-Za-z]+(?:\^-?\d+)?\s*[*\/]\s*)*$/;
const literalUnits = s => { const out = []; for (const m of String(s).matchAll(NAME_RE)) if (LITERAL_UNIT.test(String(s).slice(0, m.index))) out.push(m[0]); return out; };

/**
 * Check a form with iCalPad's parser and settle small mistakes code can fix every time.
 * Returns { form, dropped: [{ item, reason }], notes: [] }. Dropped items are listed in the reply, never built.
 */
function check(form, opts = {}) {
  const f = clone(form), dropped = [], notes = [], units = unitNames();
  if (f.kind !== 'worksheet') return { form: f, dropped, notes };
  // Unit symbols used anywhere: a variable with the same name would hide them (m for mass hides meters).
  const usedUnits = new Set();
  for (const it of f.items) { for (const n of idents(it.unit)) usedUnits.add(n); for (const n of literalUnits(it.expr)) if (units.has(n)) usedUnits.add(n); }
  const names = new Map(), out = [], ren = new Map();
  for (const it0 of f.items) {
    const it = clone(it0);
    const drop = reason => dropped.push({ item: it0, reason });
    if (it.type === 'heading' || it.type === 'text') {
      if (!it.text) continue;
      // Text never states a computed value ("M = 54 kN m"): that belongs to a result line.
      if (/[=≈]\s*-?\d/.test(it.text) && f.items.some(o => o.type === 'formula' || o.type === 'result')) { drop('text may not state a computed value'); continue; }
      out.push(it); continue;
    }
    if ((it.type === 'given' || it.type === 'formula') && !it.name) { drop('it has no name'); continue; }
    if (it.type === 'given' || it.type === 'formula') {
      if (units.has(it.name) && usedUnits.has(it.name)) {   // m for a mass where m also means meters, g for gravity where grams appear …
        let n = it.name + '_1'; while (names.has(n)) n += '1';
        ren.set(it.name, n); notes.push(`Renamed ${it.name} to ${n}, because ${it.name} is also a unit used here.`); it.name = n;
      }
    }
    for (const [a, b] of ren) { it.expr = renameIn(it.expr, a, b); }
    if (it.type === 'given') {
      if (!Number.isFinite(it.value)) { drop('its value is not a number'); continue; }
      if (it.unit && !isUnit(it.unit)) { drop(`iCalPad does not know the unit "${it.unit}"`); continue; }
      if (names.has(it.name) && names.get(it.name).type === 'formula') { drop(`${it.name} is already computed by a formula`); continue; }
    }
    if (it.type === 'formula' && !it.expr) { drop('it has no formula'); continue; }
    if ((it.type === 'result' || it.type === 'check' || it.type === 'solve') && !it.expr) { drop('it is empty'); continue; }
    if (it.type === 'result' && it.unit && !isUnit(it.unit)) { it.unit = ''; notes.push(`Showed ${it.expr} in iCalPad's own unit (the unit given was not one iCalPad knows).`); }
    if (it.type === 'solve') { if (!/=/.test(it.expr)) it.expr += ' = 0'; if (!it.name) { const free = idents(it.expr).filter(n => !names.has(n) && !units.has(n) && !Core.FN[n] && !Core.NF[n] && n !== 'pi' && n !== 'e'); if (free.length === 1) it.name = free[0]; else { drop('the unknown to solve for is not clear'); continue; } } }
    if (it.type === 'check' && !/<=|>=|<|>|==/.test(it.expr)) { drop('a check needs <=, >=, < or >'); continue; }
    const ln = line(it);
    try { Core.parseStatement(ln.src); } catch (e) { drop(e.message || 'iCalPad could not read it'); continue; }
    if (it.type === 'given' || it.type === 'formula') {
      if (names.has(it.name)) {                       // the same name twice: the later formula wins over a given; otherwise keep the first
        const prev = names.get(it.name);
        if (prev.type === 'given' && it.type === 'formula') { out.splice(out.indexOf(prev), 1); dropped.push({ item: prev, reason: `${it.name} is computed by a formula` }); }
        else { drop(`${it.name} is defined twice`); continue; }
      }
      names.set(it.name, it);
    }
    out.push(it);
  }
  // A formula whose value is used nowhere and shown nowhere gets a result line, so every final value is visible.
  if (opts.showAll !== false) {
    const shown = new Set(out.filter(i => i.type === 'result').map(i => i.expr.trim()));
    const used = new Set(out.filter(i => i.type !== 'given' && i.type !== 'heading' && i.type !== 'text').flatMap(i => i.type === 'formula' ? idents(i.expr) : idents(i.expr)));
    for (const fo of out.filter(i => i.type === 'formula')) {
      if (shown.has(fo.name) || used.has(fo.name)) continue;
      out.splice(out.indexOf(fo) + 1, 0, { type: 'result', name: '', value: 0, unit: '', expr: fo.name, text: '', label: '' });
    }
  }
  f.items = out;
  return { form: f, dropped, notes };
}
/** Rename a variable in a formula. A unit written after a number ("6 m/s^2") is a unit, not the variable, and stays. */
function renameIn(expr, a, b) {
  return String(expr).replace(new RegExp(`(?<![A-Za-z0-9_'])${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9_'])`, 'g'), (m, at, whole) => LITERAL_UNIT.test(whole.slice(0, at)) && Object.prototype.hasOwnProperty.call(Core.UNITS, a) ? m : b);
}

// ---------- the worksheet back to items (hand edits, reload) ----------
/**
 * Read the blocks the assistant wrote back into items, as they are on the page now, so hand edits count.
 * regions: [{ id, type, src, al }] in reading order. A block that is no longer an item (turned into a plot,
 * or an unreadable line) is kept as { type: 'raw' } and left alone on the page.
 */
function fromBlocks(regions) {
  const items = [];
  for (const rg of regions) {
    const label = str(rg.al || '');
    if (rg.type === 'text') {
      const s = str(rg.src); if (!s) continue;
      items.push(/^#{1,3}\s/.test(s) ? { type: 'heading', name: '', value: 0, unit: '', expr: '', text: s.replace(/^#+\s*/, ''), label: '', id: rg.id } : { type: 'text', name: '', value: 0, unit: '', expr: '', text: s, label: '', id: rg.id });
      continue;
    }
    if (rg.type !== 'math') { items.push({ type: 'raw', id: rg.id }); continue; }
    const src = str(rg.src), it = readLine(src, label);
    items.push(it ? { ...it, id: rg.id } : { type: 'raw', id: rg.id, src });
  }
  return items;
}
function readLine(src, label = '') {
  let st; try { st = Core.parseStatement(src); } catch (e) { return null; }
  const base = { name: '', value: 0, unit: '', expr: '', text: '', label };
  const sv = src.match(/^solve\((.*),\s*([A-Za-z_][A-Za-z0-9_']*)\)\s*->\s*$/);
  if (sv) return { ...base, type: 'solve', expr: sv[1].trim(), name: sv[2] };
  if (st.kind === 'def' && !st.params) {
    const rhs = src.slice(src.indexOf(':=') + 2).trim();
    const m = rhs.match(/^(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)\s*(.*)$/i);
    if (m && (!m[2] || isUnit(m[2].trim()))) return { ...base, type: 'given', name: st.name, value: Number(m[1]), unit: m[2].trim() };
    return { ...base, type: 'formula', name: st.name, expr: rhs };
  }
  if (st.kind === 'eval' && st.show === 'num') { const i = src.lastIndexOf('='); return { ...base, type: 'result', expr: src.slice(0, i).trim(), unit: src.slice(i + 1).trim() }; }
  if (st.kind === 'expr' && /<=|>=|<|>/.test(src)) return { ...base, type: 'check', expr: src.trim() };
  return null;
}

// ---------- the form the model sees in a follow-up ----------
const forModel = form => JSON.stringify({ kind: 'worksheet', title: form.title || '', items: form.items.filter(i => i.type !== 'raw').map(({ type, name, value, unit, expr, text, label }) => ({ type, name, value, unit, expr, text, label })) });
function correctionPrompt(form, request) {
  return `This is the form of the current worksheet:\n${forModel(form)}\n\nThe user asks for this change: "${request}"\n\n`
    + 'Fill in the whole form again with that change made. Copy every other item exactly as it is.';
}

// ---------- is this message a new request, or a change to what was built? ----------
const CHANGE_NOUNS = /^(change|correction|fix|copy|mistake|note)\b/;
function isNewRequest(text, hasImage, form) {
  if (hasImage) return true;
  if (!form || !form.items || !form.items.some(i => i.type !== 'raw')) return true;
  const t = str(text).toLowerCase();
  if (/\b(a|another|one more)\s+new\b|\bnew\s+(worksheet|calculation|problem|sheet|page|example)\b|^(another|one more)\b|^(start over|new)\b/.test(t)) return true;
  const m = t.match(/^(?:please\s+|now\s+|ok(?:ay)?,?\s+)*(make|build|create|write|set up|do|draw up|prepare|give me)\s+(?:me\s+)?(a|an|another|one|the following)\s+([a-z]+)/);
  if (m) return !CHANGE_NOUNS.test(m[3]);
  // "Solve …", "Convert …", "What is …" with nothing from the current worksheet in it is a new problem.
  if (/^(?:please\s+)?(solve|compute|calculate|convert|evaluate|find|what is|what's|how (?:far|long|much|fast|high))\b/.test(t) && !form.items.some(i => mentions(text, i))) return true;
  return false;
}

// ---------- follow-ups: code rules on top of the model's answer ----------
const STOP = new Set('the and with from that this what make value load uses used each for into onto over under about than then also only just very more less into given worksheet'.split(' '));
const labelWords = it => (it.label || '').toLowerCase().split(/[^a-z]+/).filter(w => w.length >= 4 && !STOP.has(w));
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Does the message talk about this item (its name, or a word of its label)? */
function mentions(text, it) {
  const t = String(text);
  if (it.name) {
    const n = it.name, variants = [n, n.replace(/_/g, ''), n.replace(/_/g, ' ')].filter((v, i, a) => v && a.indexOf(v) === i);
    for (const v of variants) {
      const re = new RegExp(`(?<![A-Za-z0-9_'])${esc(v)}(?![A-Za-z0-9_'])`, v.length === 1 ? '' : 'i');
      const mm = re.exec(t);
      if (!mm) continue;
      if (v.length > 1) return true;
      // A one-letter name counts only where it reads as a symbol ("L to 8 m", "w = 20", "make h 3 m"), not as the word "a".
      const after = t.slice(mm.index + 1), before = t.slice(0, mm.index);
      if (/^\s*(=|:=|\bto\b|\bis\b|\bof\b|\bfrom\b|\bat\b|\bas\b|-?\d|$|[,.;)])/.test(after) || /\b(make|set|change|use|increase|decrease|reduce|raise|double|halve|remove|delete|drop|rename|show|the)\s+$/i.test(before)) return true;
    }
  }
  if (it.type === 'result' || it.type === 'check' || it.type === 'solve') { if (idents(it.expr).some(n => n.length > 1 && new RegExp(`(?<![A-Za-z0-9_])${esc(n)}(?![A-Za-z0-9_])`).test(t))) return true; }
  const words = labelWords(it), low = t.toLowerCase();
  return words.some(w => new RegExp(`\\b${esc(w)}s?\\b`).test(low));
}
/** Where in the message an item is named: the index of the first mention, or -1. */
function mentionAt(text, it) {
  const t = String(text), low = t.toLowerCase(); let best = -1;
  const take = i => { if (i >= 0 && (best < 0 || i < best)) best = i; };
  if (it.name) { const re = new RegExp(`(?<![A-Za-z0-9_'])${esc(it.name)}(?![A-Za-z0-9_'])`, it.name.length === 1 ? 'g' : 'gi'); for (const m of t.matchAll(re)) { if (mentions(t.slice(Math.max(0, m.index - 30), m.index + it.name.length + 30), { name: it.name })) { take(m.index); break; } } }
  for (const w of labelWords(it)) { const m = new RegExp(`\\b${esc(w)}s?\\b`).exec(low); if (m) take(m.index); }
  return best;
}
const CHANGE_ASK = /^\s*-?\d[\d.]*\s*[A-Za-z][\w*\/^]*\s*[.!]?\s*$|\b(make|set|change|use|update|increase|decrease|reduce|raise|lower|try|instead|should be|is now|now|to|becomes?)\b/i;
const ADD_WORDS = /\b(add|also|include|plus|and the|find|compute|calculate|show|check|what is|what's|solve|how)\b/i;
const REMOVE_RE = /\b(remove|delete|drop|take out|get rid of|without)\b/i;

/**
 * The guards. current: the form on the page now (read back). next: the model's answer, completed and checked.
 * Returns the form to build: everything the message does not mention stays exactly as it was.
 */
function guard(current, next, request) {
  const t = String(request);
  const cur = current.items.filter(i => i.type !== 'raw'), nx = next.items;
  const byKey = new Map(nx.map(i => [key(i), i])), byName = new Map(nx.filter(i => i.name && (i.type === 'given' || i.type === 'formula')).map(i => [i.name, i]));
  const removing = REMOVE_RE.test(t);
  // Items the model renamed on its own: a new name standing where a current one went missing, with the same label or unit.
  const curNames = new Set(cur.map(i => i.name).filter(Boolean)), orphans = nx.filter(i => (i.type === 'given' || i.type === 'formula') && i.name && !curNames.has(i.name)), taken = new Set();
  const adopt = c => {
    const o = orphans.find(x => !taken.has(x) && x.type === c.type && ((c.label && x.label && x.label.toLowerCase() === c.label.toLowerCase()) || (c.type === 'given' && c.unit && x.unit && dims(c.unit) === dims(x.unit) && orphans.filter(y => y.type === 'given' && y.unit && dims(y.unit) === dims(c.unit)).length === 1)));
    if (o) taken.add(o);
    return o;
  };
  const out = [];
  for (const c of cur) {
    const said = mentions(t, c);
    let n = (c.type === 'given' || c.type === 'formula') ? byName.get(c.name) || adopt(c) : byKey.get(key(c));
    if (!n && said && !removing && (c.type === 'result' || c.type === 'check' || c.type === 'solve')) n = nx.find(x => x.type === c.type && !cur.some(y => key(y) === key(x)));   // a changed result/check line
    if (!said) { out.push(clone(c)); continue; }                       // not mentioned: keep exactly as it was
    if (!n) { if (!removing) out.push(clone(c)); continue; }           // the model dropped it without being asked
    const m = clone(n);
    if (c.type === 'given') {
      // Never let a value become empty or zero by accident.
      const zeroAsked = new RegExp(`(?<![\\d.])0(?![\\d.])|\\bzero\\b`).test(t);
      if (!(Number.isFinite(m.value)) || (m.value === 0 && c.value !== 0 && !zeroAsked)) m.value = c.value;
      if (!m.unit && c.unit) m.unit = c.unit;
      if (m.type !== 'given') { out.push(clone(c)); continue; }
    }
    if (c.type === 'formula' && (!m.expr || m.type !== 'formula')) m.expr = c.expr;
    if (!m.label) m.label = c.label;
    m.name = c.name;                                                    // names change only through "rename"
    out.push(m);
  }
  // New items: kept when the message asks to add something or names them.
  const have = new Set(out.map(key)), haveNames = new Set(out.filter(i => i.name && (i.type === 'given' || i.type === 'formula')).map(i => i.name));
  for (const n of nx) {
    if (taken.has(n) || have.has(key(n)) || (n.name && (n.type === 'given' || n.type === 'formula') && haveNames.has(n.name))) continue;
    if (cur.some(c => key(c) === key(n))) continue;
    if (n.type === 'heading' || n.type === 'text') continue;
    if (ADD_WORDS.test(t) || mentions(t, n) || (n.type === 'given' && numbersIn(t).some(p => Math.abs(p.value - n.value) <= 1e-9 * Math.max(1, Math.abs(p.value))))) {
      // A new given goes before the first item that uses it; anything else at the end.
      const users = n.name ? out.findIndex(i => i.type !== 'given' && idents(i.expr).includes(n.name)) : -1;
      if (n.type === 'given' && users >= 0) out.splice(users, 0, clone(n)); else out.push(clone(n));
      have.add(key(n)); if (n.name) haveNames.add(n.name);
    }
  }
  return { ...clone(next), kind: 'worksheet', title: current.title || next.title, items: out };
}

/**
 * Changes code reads from the message itself, whatever the model did: explicit values with a unit,
 * "remove …", "rename … to …". Returns { form, notes }.
 */
function applyPhrases(current, form, request) {
  const f = clone(form), notes = [], t = normalizeUnits(String(request));
  // rename X to Y
  const rn = t.match(/\brename\s+([A-Za-z_][A-Za-z0-9_']*)\s+(?:to|as|into)\s+([A-Za-z_][A-Za-z0-9_']*)/i);
  if (rn) {
    const a = rn[1], b = normName(rn[2]), it = f.items.find(i => i.name === a && (i.type === 'given' || i.type === 'formula'));
    if (it && b && !f.items.some(i => i.name === b)) { for (const i of f.items) { if (i.name === a) i.name = b; i.expr = renameIn(i.expr, a, b); } }
  }
  // remove / delete X (and the lines that only showed X)
  const rm = t.match(/\b(?:remove|delete|drop|take out|get rid of)\s+(?:the\s+)?(.+)$/i);
  if (rm) {
    const what = rm[1];
    // "the deflection check", "the result for M": only lines of that kind go; the quantity itself stays.
    const only = /\bchecks?\b/i.test(what) ? 'check' : /\b(results?|lines? showing|display)\b/i.test(what) ? 'result' : /\b(solve|solution)\b/i.test(what) ? 'solve' : null;
    const named = f.items.filter(i => i.name && mentions(what, i)).map(i => i.name);
    const gone = only
      ? f.items.filter(i => i.type === only && (!named.length || idents(i.expr).some(n => named.includes(n)) || named.includes(i.name)))
      : f.items.filter(i => (i.type === 'given' || i.type === 'formula' || i.type === 'check' || i.type === 'solve' || i.type === 'result') && mentions(what, i) && (i.type !== 'result' || idents(i.expr).length <= 1));
    const goneNames = new Set(gone.map(i => i.name).filter(Boolean));
    f.items = f.items.filter(i => !gone.includes(i) && !(i.type === 'result' && idents(i.expr).length === 1 && goneNames.has(i.expr.trim())));
    const users = f.items.filter(i => i.type !== 'given' && idents(i.expr).some(n => goneNames.has(n)));
    if (users.length) notes.push(`${[...goneNames].join(', ')} ${goneNames.size === 1 ? 'was' : 'were'} removed, but ${users.map(u => u.name || u.expr).join(', ')} still ${users.length === 1 ? 'uses' : 'use'} ${goneNames.size === 1 ? 'it' : 'them'}.`);
  }
  // Explicit values: a number (with or without a unit) next to a name or a label word.
  const givens = f.items.filter(i => i.type === 'given');
  const pairs = numbersIn(t), used = new Set();
  for (const p of pairs) {
    let target = null, bestD = Infinity;
    for (const g of givens) {
      if (used.has(g)) continue;
      const at = mentionAt(t, g); if (at < 0) continue;
      const clause = /[.;\n]|\band\b|,/i;
      const between = at < p.at ? t.slice(at, p.at) : t.slice(p.end, at);
      if (clause.test(between.replace(/\d+\.\d+/g, '0'))) continue;          // the name and the number are in different parts of the message
      if (p.unit && g.unit && dims(p.unit) !== dims(g.unit)) continue;
      const d = at < p.at ? p.at - at : (at - p.end) + 0.5;                   // "w to 25 kN/m" (name first) is preferred over "25 kN/m w"
      if (d < bestD) { bestD = d; target = g; }
    }
    // No name next to it: the only value of that kind ("make it 8 m" with one length), but only in a message that asks for a change.
    if (!target && p.unit && CHANGE_ASK.test(t)) { const same = givens.filter(g => !used.has(g) && g.unit && dims(g.unit) === dims(p.unit)); if (same.length === 1 && !pairs.some(q => q !== p && q.unit && dims(q.unit) === dims(p.unit))) target = same[0]; }
    if (!target) continue;
    // A number that only multiplies ("double", "times 2") or names a count is not a new value.
    if (/\b(times|twice|double|half|percent|%)\b/i.test(t.slice(Math.max(0, p.at - 12), p.end + 10))) continue;
    target.value = p.value; if (p.unit) target.unit = p.unit; used.add(target);
  }
  // "double" / "halve" a named value
  const dbl = t.match(/\b(double|halve)\s+(?:the\s+)?(.+?)(?:[.,;]|$)/i);
  if (dbl) for (const g of givens) if (!used.has(g) && mentions(dbl[2], g)) { const k = /double/i.test(dbl[1]) ? 2 : 0.5; const c = current.items.find(i => i.type === 'given' && i.name === g.name); if (c) g.value = c.value * k; }
  return { form: f, notes };
}

/** The finished follow-up: the model's raw answer, completed, checked, guarded and with the message's own values applied. */
function finishCorrection(current, raw, request) {
  const o = parseAnswer(raw);
  if (!o) return null;
  const c = complete(o);
  if (c.kind === 'not_supported' && !/\b(add|change|set|make|remove|rename|show)\b/i.test(request)) return { form: c, dropped: [], notes: [] };
  const g = guard(current, { ...c, kind: 'worksheet' }, request);
  const p = applyPhrases(current, g, request);
  const k = check(p.form, { showAll: false });
  return { form: k.form, dropped: k.dropped, notes: [...p.notes, ...k.notes] };
}
/** A first request: the model's raw answer, completed and checked. */
function finishFirst(raw) {
  const o = parseAnswer(raw);
  if (!o) return null;
  const c = complete(o);
  if (c.kind === 'not_supported') return { form: c, dropped: [], notes: [] };
  return check(c);
}

/** Requests the basic mode does not try, whatever the model says (it sometimes "builds" them anyway). */
function outOfScope(text) {
  const t = String(text).toLowerCase();
  return /\b(plot|graph|chart|draw|sketch|diagram|animate|essay|poem|story|translate|write (?:a |some )?code|program in|python|javascript|excel)\b/.test(t)
    || /\b(design|detail)\b[^.]*\b(reinforcement|connection|footing|foundation|building)\b/.test(t);
}

// ---------- the reply: what was read, what was assumed, what changed ----------
const prettyUnit = u => String(u || '').replace(/\^2/g, '²').replace(/\^3/g, '³').replace(/\^4/g, '⁴').replace(/\^-1/g, '⁻¹').replace(/\*/g, '·');
const SUPS = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻' };
/** A number or result as people write it: 8e7 → 8×10⁷, kN*m → kN·m, mm^4 → mm⁴. For the reply only; the page keeps iCalPad syntax. */
const pretty = s => prettyUnit(String(s).replace(/(\d)e([+-]?)(\d+)/g, (m, d, sg, e) => `${d}×10${[...(sg === '-' ? '-' : '') + e].map(c => SUPS[c]).join('')}`));
const showGiven = g => pretty(`${fmt(g.value)}${g.unit ? ' ' + g.unit : ''}`);
/**
 * Rows of the table under a basic-mode reply: what the model read (from the message or the picture) and what was
 * assumed (a value the message does not contain). request: the user's text; picture: whether an image was sent.
 */
function describe(form, request, picture) {
  const rows = [], nums = numbersIn(normalizeUnits(request || ''));
  const inMessage = g => nums.some(p => Math.abs(p.value - g.value) <= 1e-9 * Math.max(1, Math.abs(g.value)) || (p.unit && g.unit && dims(p.unit) === dims(g.unit) && Math.abs(Core.unitInfo(p.unit).f * p.value - Core.unitInfo(g.unit).f * g.value) <= 1e-9 * Math.abs(Core.unitInfo(g.unit).f * g.value)));
  for (const it of form.items) {
    if (it.type === 'given') rows.push({ kind: 'given', name: it.name, label: it.label, value: showGiven(it), source: inMessage(it) ? 'read' : picture ? 'read from the picture' : 'assumed', item: it });
    else if (it.type === 'formula') rows.push({ kind: 'formula', name: it.name, label: it.label, value: it.expr, source: 'formula', item: it });
  }
  return rows;
}
/** What a follow-up changed, in words: "g: 9.81 m/s² → 9.80665 m/s²". */
function changes(a, b) {
  const out = [], A = a.items.filter(i => i.type !== 'raw'), B = b.items.filter(i => i.type !== 'raw');
  const nameOf = i => i.type === 'given' || i.type === 'formula' ? i.name : null;
  const desc = i => i.type === 'given' ? `${i.name} = ${showGiven(i)}` : i.type === 'formula' ? `${i.name} = ${i.expr}` : i.type === 'result' ? `show ${i.expr}${i.unit ? ' in ' + prettyUnit(i.unit) : ''}` : i.type === 'solve' ? `solve ${i.expr} for ${i.name}` : i.type === 'check' ? `check ${i.expr}` : i.text;
  for (const x of B) {
    const n = nameOf(x), y = n ? A.find(i => nameOf(i) === n) : A.find(i => key(i) === key(x));
    if (!y) { out.push(`Added: ${desc(x)}`); continue; }
    if (x.type === 'given' && y.type === 'given' && (x.value !== y.value || x.unit !== y.unit)) out.push(`${n}: ${showGiven(y)} → ${showGiven(x)}`);
    else if (x.type === 'formula' && y.type === 'formula' && x.expr !== y.expr) out.push(`${n}: ${y.expr} → ${x.expr}`);
    else if (x.type !== y.type) out.push(`${n}: ${desc(y)} → ${desc(x)}`);
  }
  for (const y of A) { const n = nameOf(y); if (!(n ? B.some(i => nameOf(i) === n) : B.some(i => key(i) === key(y)))) out.push(`Removed: ${desc(y)}`); }
  // A rename shows as one line, not as a removal and an addition.
  const rem = out.filter(s => s.startsWith('Removed: ')), add = out.filter(s => s.startsWith('Added: '));
  for (const r of rem) { const n = r.match(/^Removed: ([A-Za-z_][\w']*) = (.*)$/); if (!n) continue; const a2 = add.find(s => s.endsWith(' = ' + n[2])); if (a2) { const nn = a2.match(/^Added: ([A-Za-z_][\w']*) =/); if (nn) { out.splice(out.indexOf(r), 1); out.splice(out.indexOf(a2), 1, `Renamed ${n[1]} to ${nn[1]}`); } } }
  return out;
}

/** A result in the unit asked for, with six significant digits, from iCalPad's own value (no rounding of a rounded text). */
function inUnit(r, unit) {
  try {
    if (!unit || !r.value) return null;
    const q = Core.quant(Core.numericC(r.value)), u = Core.unitInfo(unit);
    if (!q || typeof q.v !== 'number' || Core.dimsOf(q.u).join() !== u.d.join()) return null;
    return `${fmt(q.v / u.f)} ${unit}`;
  } catch (e) { return null; }
}
/**
 * Results computed by iCalPad for the result, solve and check lines, with more digits than the page shows (303.75, not 303.8).
 * page: { regions, ids } — the whole worksheet in reading order and the block id of each item — so names defined
 * elsewhere on the page count; without it the items are evaluated on their own.
 */
function results(form, page) {
  const ids = page ? page.ids : form.items.map((_, i) => 'b' + i);
  const regions = page ? page.regions : form.items.map(line).map((l, i) => l && l.type === 'math' ? { id: 'b' + i, type: 'math', src: l.src } : null).filter(Boolean);
  let res; const saved = Core.C.sig;
  try { Core.C.sig = 6; res = Core.evalDoc(regions).results; } finally { Core.C.sig = saved; }
  const out = [];
  form.items.forEach((it, i) => {
    const r = ids[i] && res.get(ids[i]); if (!r) return;
    if (it.type === 'result' || it.type === 'solve') out.push({ what: it.type === 'solve' ? `${it.name} from ${it.expr}` : it.expr, value: r.err ? null : inUnit(r, it.unit) || r.text || '', err: r.err || null, item: it });
    else if (it.type === 'check') out.push({ what: it.expr, value: r.err ? null : r.kind === 'check' ? (r.check ? 'OK' : 'NG') : '', err: r.err || null, item: it });
    else if (r.err && (it.type === 'formula' || it.type === 'given')) out.push({ what: it.name, value: null, err: r.err, item: it });
  });
  return out;
}

return { SCHEMA, INSTRUCTIONS, TYPES, normalizeUnits, numbersIn, normName, normUnit, normExpr, parseAnswer, complete, line, check, fromBlocks, readLine, forModel, correctionPrompt,
  isNewRequest, mentions, guard, applyPhrases, finishCorrection, finishFirst, outOfScope, describe, changes, results, fmt, prettyUnit, pretty, key };
})();
if (typeof module !== 'undefined') module.exports = Basic;
