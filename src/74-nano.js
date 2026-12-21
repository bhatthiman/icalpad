/* ================= iCalPad assistant: Gemini Nano, the model built into desktop Chrome =================
   Chrome's Prompt API (window.LanguageModel). Free, no key, and it runs on this computer: nothing is sent anywhere.
   The model is small, so it does not drive iCalPad's tools. It fills one form (src/73-basic.js) and iCalPad writes
   the worksheet from it and does all the math.
   Chrome downloads the model once (about 4 GB) the first time a site creates a session, so a session is created only
   after the user clicks Download, or when Chrome says the model is already on this computer. Checking whether this
   browser can run it (availability) creates nothing and downloads nothing. */
const Nano = (() => {
'use strict';
// The same options for availability() and create(), so Chrome answers about the session it will really make.
const OPTIONS = { expectedInputs: [{ type: 'text', languages: ['en'] }, { type: 'image' }], expectedOutputs: [{ type: 'text', languages: ['en'] }] };
const api = () => { try { const L = typeof LanguageModel !== 'undefined' ? LanguageModel : null; return L && typeof L.availability === 'function' && typeof L.create === 'function' ? L : null; } catch (e) { return null; } };
let state = 'idle', progress = 0, error = '', base = null, creating = null;
const subs = new Set();
const emit = () => { for (const f of subs) { try { f(); } catch (e) { /* a listener's own problem */ } } };
const set = (s, p) => { state = s; if (p !== undefined) progress = p; emit(); };
const msg = e => String((e && e.message) || e || 'unknown error').slice(0, 240);

/** Ask Chrome whether Gemini Nano can run here and whether it is downloaded. Creates nothing. */
async function check() {
  const L = api();
  if (!L) { set('unsupported'); return state; }
  if (state === 'idle') set('checking');
  try {
    const a = String(await L.availability(OPTIONS));
    const s = a === 'available' || a === 'downloadable' || a === 'downloading' ? a : 'unavailable';
    // While our own download runs, Chrome may still say "downloadable"; keep showing the progress.
    if (!(state === 'downloading' && s !== 'available' && s !== 'unavailable')) set(s);
    return state;
  } catch (e) { error = msg(e); set('error'); return state; }
}

/** The session with the instructions. Creating it downloads the model if it is not on this computer yet. */
function baseSession() {
  if (base) return Promise.resolve(base);
  const L = api();
  if (!L) return Promise.reject(new Error('This browser does not have Gemini Nano.'));
  if (!creating) {
    creating = Promise.resolve().then(() => L.create({
      ...OPTIONS,
      initialPrompts: [{ role: 'system', content: Basic.INSTRUCTIONS }],
      monitor(m) { m.addEventListener('downloadprogress', e => { const p = Math.max(0, Math.min(1, Number(e.loaded) || 0)); if (state !== 'available') set('downloading', p); else progress = p; }); },
    })).then(s => { base = s; error = ''; set('available', 1); return s; }, e => { creating = null; error = msg(e); set('error'); check(); throw e; });
  }
  return creating;
}

/** Start the one-time download. Only from the Download button. */
function download() {
  if (state === 'downloading' || base) return;
  error = ''; set('downloading', 0);
  baseSession().catch(() => undefined);
}

/**
 * One question to the model, with the form's schema as the answer's shape. A fresh copy of the base session
 * answers it, so no question sees an earlier one, and the copy is destroyed afterwards.
 * text: the message. images: Blobs. Returns the raw answer (a JSON string).
 */
async function ask(text, images, signal) {
  if (state !== 'available' && !base) throw new Error('Gemini Nano is not ready on this computer yet.');
  const b = await baseSession();
  const s = typeof b.clone === 'function' ? await b.clone({ signal }) : b;
  try {
    const content = [{ type: 'text', value: text }, ...(images || []).map(value => ({ type: 'image', value }))];
    return String(await s.prompt([{ role: 'user', content }], { responseConstraint: Basic.SCHEMA, signal }));
  } finally { if (s !== b) { try { s.destroy && s.destroy(); } catch (e) { /* already gone */ } } }
}

return {
  OPTIONS, check, download, ask,
  state: () => state, progress: () => progress, error: () => error,
  on(f) { subs.add(f); return () => subs.delete(f); },
  /** Tests only: forget the session, as on a new page. */
  _reset() { state = 'idle'; progress = 0; error = ''; base = null; creating = null; },
};
})();
