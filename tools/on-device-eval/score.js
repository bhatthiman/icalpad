// Scoring for the on-device evaluation. makeScore(Core, Basic) works in Node (selftest.js) and in the browser bundle.
(function (root) {
function makeScore(Core, Basic) {
  const si = (value, unit) => { const u = Core.unitInfo(unit || '1'); return { v: value * u.f, d: u.d.join() }; };
  const close = (a, b, tol) => Math.abs(a - b) <= tol * Math.max(Math.abs(b), 1e-300);
  /** Every value the worksheet computes from a form: result lines, solve lines, checks, and each formula's value. */
  function computed(form) {
    const regions = [];
    form.items.forEach((it, i) => { const l = Basic.line(it); if (l && l.type === 'math') regions.push({ id: 'b' + i, type: 'math', src: l.src }); });
    form.items.forEach((it, i) => { if (it.type === 'formula' && it.name) regions.push({ id: 'x' + i, type: 'math', src: it.name + ' =' }); });
    let res; const sig = Core.C.sig; try { Core.C.sig = 8; res = Core.evalDoc(regions).results; } finally { Core.C.sig = sig; }
    const vals = [], checks = [], roots = [], errors = [];
    for (const rg of regions) {
      const r = res.get(rg.id); if (!r) continue;
      if (r.err) { errors.push(`${rg.src}: ${r.err}`); continue; }
      if (r.kind === 'check') checks.push(r.check ? 'OK' : 'NG');
      if (/^solve\(/.test(rg.src)) { for (const m of String(r.text || '').matchAll(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/g)) roots.push(Number(m[0])); continue; }
      try { const q = Core.quant(Core.numericC(r.value)); if (q && typeof q.v === 'number' && Number.isFinite(q.v)) vals.push({ v: q.v, d: Core.dimsOf(q.u).join() }); } catch (e) { /* not a number */ }
    }
    return { vals, checks, roots, errors };
  }
  /** A first request: is every expected value computed by the worksheet built from this form? */
  function first(form, kase) {
    if (!form) return { ok: false, why: 'no form' };
    if (kase.expect === 'not_supported') return form.kind === 'not_supported' ? { ok: true } : { ok: false, why: 'built a worksheet for an out-of-scope request' };
    if (form.kind === 'not_supported') return { ok: false, why: 'said not_supported' };
    const c = computed(form), miss = [];
    for (const e of kase.expect) { const t = si(e.value, e.unit); if (!c.vals.some(x => x.d === t.d && close(x.v, t.v, 0.005))) miss.push(`${e.value} ${e.unit}`); }
    if (kase.check && !c.checks.includes(kase.check)) miss.push(`check ${kase.check}`);
    if (kase.roots) for (const r of kase.roots) if (!c.roots.some(x => close(x, r, 1e-6) || Math.abs(x - r) < 1e-9)) miss.push(`root ${r}`);
    return miss.length ? { ok: false, why: 'missing ' + miss.join(', ') + (c.errors.length ? ' | errors: ' + c.errors.slice(0, 2).join('; ') : '') } : { ok: true };
  }
  /** A follow-up: is the whole form right afterwards (givens, formulas, checks, a result's unit)? */
  function follow(form, kase) {
    if (!form) return { ok: false, why: 'no form' };
    if (form.kind === 'not_supported') return { ok: false, why: 'said not_supported' };
    const why = [], giv = form.items.filter(i => i.type === 'given'), want = kase.givens;
    const names = giv.map(g => g.name).sort().join(','), wantNames = Object.keys(want).sort().join(',');
    if (names !== wantNames) why.push(`givens ${names} (want ${wantNames})`);
    for (const g of giv) {
      const w = want[g.name]; if (!w) continue;
      let a, b; try { a = si(g.value, g.unit); b = si(w[0], w[1]); } catch (e) { why.push(`${g.name} unit "${g.unit}"`); continue; }
      if (a.d !== b.d || !close(a.v, b.v, 1e-9)) why.push(`${g.name} = ${g.value} ${g.unit} (want ${w[0]} ${w[1]})`);
    }
    if (kase.formulas) { const f = form.items.filter(i => i.type === 'formula').map(i => i.name).sort().join(','), wf = kase.formulas.slice().sort().join(','); if (f !== wf) why.push(`formulas ${f} (want ${wf})`); }
    if (kase.checks !== undefined) { const n = form.items.filter(i => i.type === 'check').length; if (n !== kase.checks) why.push(`${n} checks (want ${kase.checks})`); }
    if (kase.result && !form.items.some(i => i.type === 'result' && i.expr.replace(/\s+/g, '') === kase.result[0] && Basic.normUnit(i.unit) === kase.result[1])) why.push(`no result ${kase.result[0]} in ${kase.result[1]}`);
    return why.length ? { ok: false, why: why.join('; ') } : { ok: true };
  }
  /** "Nano alone": the answer only parsed and completed. "Final": with iCalPad's code rules, as the app uses it. */
  const raw = text => { const o = Basic.parseAnswer(text); return o ? Basic.complete(o) : null; };
  const finalFirst = text => { const r = Basic.finishFirst(text); return r && r.form; };
  const finalFollow = (start, text, msg) => { const r = Basic.finishCorrection(start, text, msg); return r && r.form; };
  return { computed, first, follow, raw, finalFirst, finalFollow };
}
if (typeof module !== 'undefined') module.exports = makeScore; else root.EvalMakeScore = makeScore;
})(typeof window !== 'undefined' ? window : globalThis);
