// The on-device evaluation runner, for a Chrome page with Gemini Nano (Chrome's Prompt API) and iCalPad open.
// It is bundled (build.js) with the basic-mode code under test, the cases, the scoring and the pictures.
// In the page console:  __evStart('dev', 3)  then  __evStatus()  until done, then  __evRows(0, 20).
// Nothing is changed on the page and nothing is stored: results live in window.__ev until the tab is closed.
/* global Core, Basic, EvalCases, EvalMakeScore, EvalImages */
const EV = window.__ev = { state: 'idle', set: '', rows: [], total: 0, done: 0, error: '', started: 0 };
const SC = EvalMakeScore(Core, Basic);
const OPTIONS = { expectedInputs: [{ type: 'text', languages: ['en'] }, { type: 'image' }], expectedOutputs: [{ type: 'text', languages: ['en'] }] };
let base = null;
async function session() {
  if (base) return base;
  if (typeof LanguageModel === 'undefined') throw new Error('This browser has no Prompt API (LanguageModel).');
  const a = await LanguageModel.availability(OPTIONS);
  if (a !== 'available') throw new Error('Gemini Nano is not ready here: ' + a + '. Nothing was downloaded by this script.');
  base = await LanguageModel.create({ ...OPTIONS, initialPrompts: [{ role: 'system', content: Basic.INSTRUCTIONS }] });
  return base;
}
const blobOf = async name => (await fetch(EvalImages[name])).blob();
async function ask(text, blob) {
  const b = await session(), s = await b.clone(), ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 90000);
  try {
    const content = [{ type: 'text', value: text }, ...(blob ? [{ type: 'image', value: blob }] : [])];
    return String(await s.prompt([{ role: 'user', content }], { responseConstraint: Basic.SCHEMA, signal: ctrl.signal }));
  } finally { clearTimeout(t); try { s.destroy(); } catch (e) { /* gone */ } }
}
async function runFirst(set, c, rep) {
  const t0 = performance.now(), blob = c.image ? await blobOf(c.image) : null;
  const text = Basic.normalizeUnits(c.text || '') || 'Write the worksheet for the calculation in this picture.';
  let answer = '', err = '';
  try { answer = await ask(text, blob); } catch (e) { err = String(e && e.message || e); }
  const ms = Math.round(performance.now() - t0);
  const r = err ? { ok: false, why: err } : SC.first(SC.raw(answer), c), f = err ? r : SC.first(SC.finalFirst(answer), c);
  return { set, kind: 'first', id: c.id, rep, ms, raw: r.ok, final: f.ok, whyRaw: r.why || '', why: f.why || '', answer: answer.slice(0, 1500) };
}
async function runFollow(set, c, rep) {
  const start = EvalCases.START[c.start], t0 = performance.now();
  let answer = '', err = '';
  try { answer = await ask(Basic.correctionPrompt(start, Basic.normalizeUnits(c.msg))); } catch (e) { err = String(e && e.message || e); }
  const ms = Math.round(performance.now() - t0);
  const r = err ? { ok: false, why: err } : SC.follow(SC.raw(answer), c), f = err ? r : SC.follow(SC.finalFollow(start, answer, c.msg), c);
  return { set, kind: 'follow', id: c.id, rep, ms, raw: r.ok, final: f.ok, whyRaw: r.why || '', why: f.why || '', answer: answer.slice(0, 1500) };
}
async function run(setName, reps, which) {
  const set = EvalCases.SETS[setName]; if (!set) throw new Error('No set ' + setName);
  const jobs = [];
  for (let rep = 1; rep <= reps; rep++) {
    if (which !== 'follow') for (const c of set.first) jobs.push(() => runFirst(setName, c, rep));
    if (which !== 'first') for (const c of set.follow) jobs.push(() => runFollow(setName, c, rep));
  }
  Object.assign(EV, { state: 'running', set: setName, total: EV.total + jobs.length, error: '', started: EV.started || Date.now() });
  for (const j of jobs) { EV.rows.push(await j()); EV.done++; }
  EV.state = 'done';
}
window.__evStart = (setName, reps = 3, which = 'both') => {
  if (EV.state === 'running') return 'already running';
  run(setName, reps, which).catch(e => { EV.state = 'error'; EV.error = String(e && e.message || e); });
  return 'started ' + setName;
};
/** A short status line (tool output is cut at about 1,000 characters). */
window.__evStatus = () => {
  const by = k => { const rows = EV.rows.filter(r => r.kind === k); return `${k}: raw ${rows.filter(r => r.raw).length}/${rows.length}, final ${rows.filter(r => r.final).length}/${rows.length}`; };
  const ms = EV.rows.map(r => r.ms).sort((a, b) => a - b);
  return `${EV.state} ${EV.set} ${EV.done}/${EV.total} | ${by('first')} | ${by('follow')} | median ${ms.length ? ms[ms.length >> 1] : 0} ms, slowest ${ms.length ? ms[ms.length - 1] : 0} ms${EV.error ? ' | ERROR ' + EV.error : ''}`;
};
/** Rows in a compact form, a few at a time. */
window.__evRows = (from = 0, n = 10, full = false) => EV.rows.slice(from, from + n).map(r => full ? r : `${r.set}|${r.id}|${r.rep}|${r.ms}ms|raw ${r.raw ? 'ok' : 'NO'}|final ${r.final ? 'ok' : 'NO'}${r.final ? '' : '|' + r.why.slice(0, 120)}`).join('\n');
window.__evFailures = (setName, n = 5, from = 0) => EV.rows.filter(r => (!setName || r.set === setName) && !r.final).slice(from, from + n).map(r => `${r.id}#${r.rep}: ${r.why.slice(0, 160)}\n  ${r.answer.slice(0, 600)}`).join('\n');
window.__evClear = () => { EV.rows = []; EV.total = 0; EV.done = 0; EV.state = 'idle'; EV.started = 0; return 'cleared'; };
window.__evDone = () => { try { if (base) base.destroy(); } catch (e) { /* gone */ } base = null; return 'session closed'; };
