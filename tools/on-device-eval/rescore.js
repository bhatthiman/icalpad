// Scores saved answers again with the current rules, without asking the model again:
// __rescore(rows, answers) -> per set, "Nano alone" and "with iCalPad's rules", as the app uses them
// (the app answers out-of-scope requests before asking the model, so that check is part of "with rules").
/* global Basic, EvalCases, EvalMakeScore */
window.__rescore = (rows, answers) => {
  const SC = EvalMakeScore(Core, Basic), out = [];
  const find = (set, id) => { const S = EvalCases.SETS[set]; return S.first.find(c => c.id === id) ? ['first', S.first.find(c => c.id === id)] : ['follow', S.follow.find(c => c.id === id)]; };
  rows.forEach((r, i) => {
    const a = answers[i] && answers[i].a; const [kind, c] = find(r.set, r.id);
    if (!c || a === undefined) { out.push({ ...r, rescored: false }); return; }
    let raw, fin;
    if (kind === 'first') {
      raw = SC.first(SC.raw(a), c).ok;
      const scoped = !c.image && Basic.outOfScope(c.text || '');
      fin = scoped ? c.expect === 'not_supported' : SC.first(SC.finalFirst(a), c).ok;
    } else {
      const start = EvalCases.START[c.start];
      raw = SC.follow(SC.raw(a), c).ok; fin = SC.follow(SC.finalFollow(start, a, c.msg), c).ok;
    }
    out.push({ set: r.set, kind, id: r.id, rep: r.rep, ms: r.ms, raw, final: fin, rescored: true });
  });
  window.__res = out;
  const sum = (set, kind) => { const x = out.filter(o => o.set === set && o.kind === kind && o.rescored); return `${set} ${kind}: raw ${x.filter(o => o.raw).length}/${x.length}, final ${x.filter(o => o.final).length}/${x.length}`; };
  return ['heldA', 'heldB', 'dev'].flatMap(s => [sum(s, 'first'), sum(s, 'follow')]).join('\n');
};
window.__resTable = set => { const m = new Map(); for (const r of window.__res.filter(r => r.set === set)) { const x = m.get(r.id) || { raw: 0, fin: 0, n: 0 }; x.n++; x.raw += r.raw; x.fin += r.final; m.set(r.id, x); } return [...m].map(([k, x]) => `${k.split(' ')[0]} ${x.raw}/${x.n} ${x.fin}/${x.n}`).join(', '); };
