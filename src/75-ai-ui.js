/* ================= iCalPad assistant: the chat panel =================
   Optional. Two AI models, chosen under Settings → AI model:
   - Claude, with the user's own Anthropic API key. Nothing is sent to Anthropic until the user enters a key and sends a message.
   - Gemini Nano, the small model built into desktop Chrome (src/74-nano.js). Free, no key, nothing leaves the computer.
     It fills one form (src/73-basic.js) and iCalPad writes the worksheet from it: the "basic mode".
   The panel changes the worksheet only through window.iCalPad.cmd, the same functions the page's own buttons use.
   Model text is never turned into an HTML string: Claude's replies are drawn by ChatFormat from parsed tokens, and the
   basic mode's replies are built from DOM nodes with textContent. */
(() => {
'use strict';
const P = window.iCalPad;
if (!P || !P.cmd || typeof AICore === 'undefined') return;
const A = AICore, Cmd = P.cmd, { toast, el, esc, narrow } = P.ui;
const CF = typeof ChatFormat !== 'undefined' ? ChatFormat : null;
const BASIC = typeof Basic !== 'undefined' && typeof Nano !== 'undefined';
const store = name => { try { const s = window[name]; s.getItem('x'); return s; } catch (e) { return null; } };
const LOCAL = store('localStorage'), SESSION = store('sessionStorage');
const pref = (k, v) => { try { if (v === undefined) return LOCAL && LOCAL.getItem(k); LOCAL && LOCAL.setItem(k, v); } catch (e) { return null; } return null; };
A.forgetOpenRouter(LOCAL, SESSION);
const keys = A.KeyStore(LOCAL, SESSION);
const svg = d => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICON = {
  // iCalPad's own sparkle: a large four-point star with gently curved sides, a small one above it and a dot.
  spark: '<svg class="ic spark" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 3.2c.55 4.6 2.2 6.6 7.4 7.6-5.2 1-6.85 3-7.4 7.6-.55-4.6-2.2-6.6-7.4-7.6 5.2-1 6.85-3 7.4-7.6z"/><path d="M18.6 2.2c.25 1.8.85 2.5 2.8 2.9-1.95.4-2.55 1.1-2.8 2.9-.25-1.8-.85-2.5-2.8-2.9 1.95-.4 2.55-1.1 2.8-2.9z"/><circle cx="18.7" cy="18.4" r="1.6"/></svg>',
  clip: svg('<path d="M15.5 7.5l-6.8 6.8a1.9 1.9 0 0 0 2.7 2.7l7.3-7.3a3.6 3.6 0 0 0-5.1-5.1l-7.4 7.4a5.3 5.3 0 0 0 7.5 7.5l5.8-5.8"/>'),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  gear: svg('<path d="M4 6h8M16 6h4M4 12h3M11 12h9M4 18h10M18 18h2"/><circle cx="14" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="16" cy="18" r="2"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
};
const NOTE = {
  claude: 'With Claude, your messages, images and the current worksheet are sent to Anthropic using your own API key. Usage is billed to your Anthropic account.',
  nano: 'With Gemini Nano, everything stays on this computer. Nothing you type or attach is sent anywhere.',
};
const NANO_TEXT = {
  what: 'Gemini Nano is the small model built into desktop Chrome. It runs on this computer: free, no key, and nothing you type or attach leaves your computer.',
  need: 'Chrome downloads it once, about 4 GB, and keeps it for every site that uses it. It needs 22 GB of free disk space, desktop Chrome 148 or later, and either a graphics card with more than 4 GB of memory or 16 GB of RAM with 4 CPU cores.',
  speed: 'It is slower than Claude: a few seconds per answer with a good graphics card, longer on a computer without one.',
  unsupported: 'This browser does not have Gemini Nano. It needs desktop Chrome 148 or later on Windows 10 or 11, macOS 13 or later, Linux or a Chromebook Plus. Phones, tablets and other browsers do not have it. Choose Claude instead.',
  unavailable: 'Chrome says this computer cannot run Gemini Nano. It needs 22 GB of free disk space, and either a graphics card with more than 4 GB of memory or 16 GB of RAM with 4 CPU cores. Free up disk space and reload the page, or choose Claude instead.',
  scope: 'Basic mode: Gemini Nano writes the givens and formulas of one calculation, and iCalPad computes every result. For PDFs, plots, long derivations or several problems at once, choose Claude.',
};
const MODE_NAME = { neat: 'Neat up', solve: 'Set up and solve' };
const NANO_MAX = 4000;                 // characters; the on-device model has a small context
const st = {
  open: false, built: false, engine: BASIC && pref('icalpad.ai.engine') === 'nano' ? 'nano' : 'claude',
  model: A.MODELS.some(m => m.id === pref('icalpad.ai.model')) ? pref('icalpad.ai.model') : A.DEFAULT_MODEL,
  mode: pref('icalpad.ai.mode') === 'solve' ? 'solve' : 'neat', messages: [], images: new Map(), refN: 0, pdfN: 0, pending: [], busy: false, ctrl: null, note: '',
  turns: [],        // replies that changed the worksheet, in order: { kind: 'claude' | 'basic', v, log, done, ... }
  gen: 0,           // bumped by New chat, so a late answer from an old chat is dropped
};
let root, logEl, setupEl, ta, attEl, sendB, stopB, fileIn, readyEl, engEl, stopAt = 0;

// ---------- building the panel (only when first opened) ----------
function build() {
  root = el(`<aside class="aip" id="aip" aria-label="AI Assistant" hidden>
    <div class="aip-hd"><span class="aip-logo">${ICON.spark}</span><div class="aip-ttl"><h2>AI Assistant</h2><p class="aip-eng"></p></div><span class="grow"></span>
      <button class="btn icon" type="button" data-a="new" title="New chat" aria-label="New chat">${ICON.plus}</button>
      <button class="btn icon" type="button" data-a="settings" title="AI Assistant settings" aria-label="AI Assistant settings">${ICON.gear}</button>
      <button class="btn icon" type="button" data-a="close" title="Close the AI Assistant" aria-label="Close the AI Assistant">${ICON.close}</button></div>
    <div class="aip-mode" role="radiogroup" aria-label="What the assistant should do">
      <button type="button" role="radio" data-mode="neat" title="Convert what you give it into clean worksheet content. No extra steps.">Neat up</button>
      <button type="button" role="radio" data-mode="solve" title="Write givens, equations, results and a check. iCalPad computes the answers.">Set up and solve</button></div>
    <div class="aip-ready" hidden></div>
    <div class="aip-log" aria-live="polite"></div>
    <div class="aip-setup" hidden></div>
    <form class="aip-in" autocomplete="off">
      <div class="aip-att"></div>
      <div class="aip-box"><textarea rows="2" aria-label="Message to the AI Assistant"></textarea>
        <div class="aip-row"><button class="btn icon" type="button" data-a="attach" title="Attach a picture or a PDF page" aria-label="Attach a picture or a PDF page">${ICON.clip}</button>
          <span class="grow"></span><span class="aip-hint">Enter sends, Shift+Enter for a new line</span>
          <button class="btn line" type="button" data-a="stop" hidden>Stop</button><button class="btn solid" type="submit" data-a="send">Send</button></div></div>
      <p class="aip-note"></p>
    </form>
    <input type="file" hidden multiple accept="image/png,image/jpeg,image/webp,image/gif,application/pdf">
  </aside>`);
  document.querySelector('.main').append(root);
  logEl = root.querySelector('.aip-log'); setupEl = root.querySelector('.aip-setup'); ta = root.querySelector('textarea'); attEl = root.querySelector('.aip-att');
  sendB = root.querySelector('[data-a="send"]'); stopB = root.querySelector('[data-a="stop"]'); fileIn = root.querySelector('input[type=file]');
  readyEl = root.querySelector('.aip-ready'); engEl = root.querySelector('.aip-eng');
  root.querySelector('[data-a="close"]').addEventListener('click', () => setOpen(false));
  root.querySelector('[data-a="settings"]').addEventListener('click', () => showSetup(setupEl.hidden));
  root.querySelector('[data-a="new"]').addEventListener('click', newChat);
  root.querySelector('[data-a="attach"]').addEventListener('click', () => fileIn.click());
  // Stop takes the place of Send, so a double click on Send must not land on Stop.
  stopB.addEventListener('click', () => { if (Date.now() < stopAt) return; if (st.ctrl) st.ctrl.abort(); });
  fileIn.addEventListener('change', () => { attach([...fileIn.files]); fileIn.value = ''; });
  for (const b of root.querySelectorAll('[data-mode]')) b.addEventListener('click', () => setMode(b.dataset.mode));
  root.querySelector('form').addEventListener('submit', e => { e.preventDefault(); send(); });
  ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } });
  ta.addEventListener('input', grow);
  ta.addEventListener('paste', e => {
    const files = [...((e.clipboardData && e.clipboardData.files) || [])].filter(okType);
    e.stopPropagation();                              // keep the page from also placing a pasted picture
    if (files.length) { e.preventDefault(); attach(files); }
  });
  root.addEventListener('dragover', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; root.classList.add('drop'); } });
  root.addEventListener('dragleave', e => { if (!root.contains(e.relatedTarget)) root.classList.remove('drop'); });
  root.addEventListener('drop', e => { e.preventDefault(); e.stopPropagation(); root.classList.remove('drop'); if (e.dataTransfer) attach([...e.dataTransfer.files]); });
  root.addEventListener('keydown', e => { if (e.key === 'Escape' && narrow()) setOpen(false); });
  if (BASIC) Nano.on(paintNano);
  setMode(st.mode); st.built = true; paintEngine(); empty();
}
function grow() { ta.style.height = 'auto'; ta.style.height = Math.min(220, Math.max(52, ta.scrollHeight + 2)) + 'px'; }
function setMode(m) {
  st.mode = m === 'solve' ? 'solve' : 'neat'; pref('icalpad.ai.mode', st.mode);
  for (const b of root.querySelectorAll('[data-mode]')) b.setAttribute('aria-checked', String(b.dataset.mode === st.mode));
}
const nano = () => st.engine === 'nano';
const modelName = () => (A.MODELS.find(m => m.id === st.model) || { name: st.model }).name;
/** Everything in the panel that depends on the chosen AI model. */
function paintEngine() {
  if (!st.built) return;
  engEl.textContent = nano() ? 'Gemini Nano, on this computer (basic mode)' : `${modelName()}, with your Anthropic key`;
  root.querySelector('.aip-mode').hidden = nano() || !setupEl.hidden;
  root.querySelector('.aip-in .aip-note').textContent = NOTE[st.engine];
  placeholder();
  paintNano();
}
function placeholder() {
  if (!ta) return;
  ta.placeholder = !nano() ? 'Type or paste a problem, or drop a photo of your work'
    : Nano.state() !== 'available' ? 'Gemini Nano is not ready yet (see above)'
    : currentBasic() ? 'Type a change, or ask for a new calculation' : 'Type a calculation, or drop a photo of handwritten work';
}
function setOpen(on) {
  if (on && !st.built) build();
  st.open = !!on; if (root) root.hidden = !on;
  document.body.classList.toggle('ai-open', st.open);
  const b = document.getElementById('b-ai'); if (b) b.setAttribute('aria-pressed', String(st.open));
  window.dispatchEvent(new Event('resize'));
  if (!on) return;
  if (nano()) { Nano.check(); showSetup(false); setTimeout(() => ta.focus(), 30); }
  else if (!keys.has()) showSetup(true);
  else { showSetup(false); setTimeout(() => ta.focus(), 30); }
}
function empty() {
  if (logEl.children.length) return;
  logEl.append(nano()
    ? el(`<div class="aip-empty"><p><b>The basic mode writes one calculation on your worksheet.</b> Type a problem with its values and units, or drop a photo of handwritten work. Gemini Nano writes the givens and formulas, and iCalPad computes every result.</p>
      <p>Then type changes, such as a new value with its unit, "remove the check" or "rename L to L_span". Each change is made in place.</p>
      <p>Check every line it writes, the same way you would check your own work.</p></div>`)
    : el(`<div class="aip-empty"><p><b>The assistant writes on your worksheet.</b> Give it a typed problem, a photo of handwritten work, a screenshot or a single PDF page. It writes definitions and equations, and iCalPad does the math.</p>
      <p><b>Neat up</b> converts what you give it. <b>Set up and solve</b> also adds results and a check.</p>
      <p>Check every line it writes, the same way you would check your own work.</p></div>`));
}

// ---------- settings: AI model, key ----------
function setEngine(e) {
  if (e === st.engine) return;
  if (st.busy) { toast('Wait for the reply to finish, or press Stop.'); showSetup(true); return; }
  const had = st.messages.length || logEl.querySelector('.am');
  st.engine = e === 'nano' && BASIC ? 'nano' : 'claude'; pref('icalpad.ai.engine', st.engine);
  if (nano() && st.pending.some(a => !a.src)) { st.pending = st.pending.filter(a => a.src); drawAtt(); toast('Gemini Nano reads pictures, not PDF files, so the PDF waiting to be sent was removed.'); }
  if (had) { newChat(); toast('AI model changed, so a new chat was started.'); }
  else { logEl.textContent = ''; empty(); }
  if (nano()) Nano.check(); else if (BASIC) Nano.idle();
  paintEngine();
}
function showSetup(on, msg) {
  if (!st.built) build();
  setupEl.hidden = !on; logEl.hidden = !!on; root.querySelector('form').hidden = !!on; readyEl.hidden = true;
  paintEngine();
  if (!on) return;
  const has = keys.has();
  setupEl.innerHTML = `<h3>AI Assistant settings</h3>
    <p>The AI Assistant is optional. Choose the AI model it uses. There is no iCalPad server.</p>
    ${BASIC ? `<label class="fld"><span>AI model</span><select id="ai-engine" aria-label="AI model">
      <option value="claude"${!nano() ? ' selected' : ''}>Claude (your Anthropic API key)</option>
      <option value="nano"${nano() ? ' selected' : ''}>Gemini Nano (free, runs on this computer)</option></select></label>` : ''}
    <div class="aip-sec" data-for="claude"${nano() ? ' hidden' : ''}>
      <p>Claude uses your own Anthropic API key and talks to Anthropic directly from this page. Get a key at <a href="https://console.anthropic.com" target="_blank" rel="noopener noreferrer">console.anthropic.com</a>.</p>
      ${msg ? `<p class="aip-warn">${esc(msg)}</p>` : ''}
      <label class="fld"><span>API key</span><input type="password" id="ai-key" autocomplete="off" spellcheck="false" placeholder="${has ? 'A key is saved. Type a new one to replace it.' : 'sk-ant-…'}"></label>
      <label class="fld"><span>Claude model</span><select id="ai-model">${A.MODELS.map(m => `<option value="${m.id}"${m.id === st.model ? ' selected' : ''}>${esc(m.name)} (${esc(m.note)})</option>`).join('')}</select></label>
      <label class="chk"><input type="checkbox" id="ai-rem"${keys.remembered() ? ' checked' : ''}> Remember key on this device</label>
      <p class="aip-small">Off: the key is kept only until you close this tab. On: it is stored in this browser until you press Forget key. The key is never put in worksheets, files, links or messages.</p>
      <div class="aip-btns"><button class="btn solid" type="button" id="ai-save">Save</button>${has ? '<button class="btn line" type="button" id="ai-forget">Forget key</button>' : ''}${has ? '<button class="btn line" type="button" id="ai-back">Back to chat</button>' : ''}</div>
    </div>
    <div class="aip-sec" data-for="nano"${nano() ? '' : ' hidden'}><div class="aip-nanocard"></div>
      <div class="aip-btns"><button class="btn solid" type="button" id="ai-nback">Back to chat</button></div></div>
    <p class="aip-note">${esc(NOTE[st.engine])}</p>`;
  const sel = setupEl.querySelector('#ai-engine');
  if (sel) sel.addEventListener('change', () => { setEngine(sel.value); showSetup(true); });
  setupEl.querySelector('#ai-nback').addEventListener('click', () => { showSetup(false); setTimeout(() => ta.focus(), 30); });
  const $k = setupEl.querySelector('#ai-key');
  setupEl.querySelector('#ai-save').addEventListener('click', () => {
    const k = $k.value.trim(), rem = setupEl.querySelector('#ai-rem').checked, model = setupEl.querySelector('#ai-model').value;
    if (!k && !has) { $k.focus(); toast('Paste your Anthropic API key first.'); return; }
    if (k && !A.looksLikeKey(k)) toast('That does not look like an Anthropic API key (they start with sk-ant-). Saved anyway.');
    if (k) keys.set(k, rem); else keys.setRemember(rem);
    $k.value = '';
    if (model !== st.model) { st.model = model; pref('icalpad.ai.model', model); if (st.messages.length) { newChat(); toast('Model changed, so a new chat was started.'); } }
    showSetup(false); setTimeout(() => ta.focus(), 30);
  });
  const f = setupEl.querySelector('#ai-forget'); if (f) f.addEventListener('click', () => { keys.forget(); toast('The key was removed from this browser.'); showSetup(true); });
  const bk = setupEl.querySelector('#ai-back'); if (bk) bk.addEventListener('click', () => showSetup(false));
  $k.addEventListener('keydown', e => { if (e.key === 'Enter') setupEl.querySelector('#ai-save').click(); });
  if (nano()) Nano.check();
  paintNano();
  setTimeout(() => (sel || (has ? setupEl.querySelector('#ai-model') : $k)).focus(), 30);
}

// ---------- Gemini Nano: what it is, whether this browser has it, the one-time download ----------
function nanoCard(box) {
  box.textContent = '';
  const p = (t, cls) => { const e = document.createElement('p'); if (cls) e.className = cls; e.textContent = t; box.append(e); return e; };
  const btn = (t, f, cls = 'btn solid') => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = t; b.addEventListener('click', f); box.append(b); return b; };
  p(NANO_TEXT.what); p(NANO_TEXT.need); p(NANO_TEXT.speed);
  const s = Nano.state();
  if (s === 'idle' || s === 'checking') p('Checking this browser…', 'muted');
  else if (s === 'unsupported') p(NANO_TEXT.unsupported, 'aip-warn');
  else if (s === 'unavailable') p(NANO_TEXT.unavailable, 'aip-warn');
  else if (s === 'downloadable') {
    if (Nano.error()) p('The last attempt failed: ' + Nano.error(), 'aip-warn');
    btn('Download Gemini Nano (about 4 GB)', () => Nano.download());
  } else if (s === 'downloading') {
    const known = Nano.progress() >= 0, pct = Math.round(Math.max(0, Nano.progress()) * 100);
    p(known ? `Downloading Gemini Nano… ${pct}%` : 'Chrome is downloading Gemini Nano…', 'aip-dl');
    const bar = document.createElement('progress'); bar.max = 1; if (known) bar.value = Nano.progress(); bar.setAttribute('aria-label', 'Download progress'); box.append(bar);
    p('You can keep working. Chrome goes on downloading in the background, and the page does not need to stay open.', 'muted');
  } else if (s === 'available') p('Ready on this computer.', 'aip-ok');
  else if (s === 'error') {
    p((Nano.errorFrom() === 'check' ? 'Chrome could not say whether Gemini Nano can run here: ' : 'Chrome could not start Gemini Nano: ') + Nano.error(), 'aip-warn');
    // Retrying a failed check only asks again; only a failed start (after Download) starts it again.
    btn('Try again', () => (Nano.errorFrom() === 'check' ? Nano.check() : Nano.download()), 'btn line');
  }
  p(NANO_TEXT.scope, 'aip-small');
}
function paintNano() {
  if (!st.built || !BASIC) return;
  for (const box of root.querySelectorAll('.aip-nanocard')) nanoCard(box);
  // In the chat, the card stays above the messages until the model is ready.
  const show = nano() && setupEl.hidden && Nano.state() !== 'available';
  readyEl.hidden = !show;
  if (show) { if (!readyEl.firstChild) readyEl.append(el('<div class="aip-nanocard"></div>')); nanoCard(readyEl.firstChild); }
  else readyEl.textContent = '';
  placeholder();
}

// ---------- attachments ----------
const okType = f => /^image\/(png|jpeg|webp|gif)$/.test(f.type) || f.type === 'application/pdf';
const readURL = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('read')); r.readAsDataURL(f); });
const loadImg = src => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('decode')); im.src = src; });
function b64(bytes) { let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768)); return btoa(s); }
function dataBlob(src) { const i = src.indexOf(','), mime = src.slice(5, src.indexOf(';')), bin = atob(src.slice(i + 1)), u = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k); return new Blob([u], { type: mime }); }
async function prep(f) {
  if (f.type === 'application/pdf') {
    if (f.size > 20e6) throw new Error(`${f.name} is larger than 20 MB.`);
    const bytes = new Uint8Array(await f.arrayBuffer()), pages = A.pdfPages(bytes);
    if (pages > 5) throw new Error(`${f.name} has about ${pages} pages. Send one page: print or export just that page to PDF.`);
    return { ref: 'pdf' + (++st.pdfN), mime: 'application/pdf', name: f.name, data: b64(bytes), pages };
  }
  const url = await readURL(f), im = await loadImg(url);
  let w = im.naturalWidth || 800, h = im.naturalHeight || 600, src = url, mime = f.type; const big = Math.max(w, h);
  if (big > 1568 || f.size > 3.5e6) {                       // the API works best with the longest side at 1568 px or less
    const k = Math.min(1, 1568 / big), cv = document.createElement('canvas'); cv.width = Math.round(w * k); cv.height = Math.round(h * k);
    const cx = cv.getContext('2d'); if (mime !== 'image/png') { cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); }
    cx.drawImage(im, 0, 0, cv.width, cv.height); w = cv.width; h = cv.height;
    src = cv.toDataURL(mime === 'image/png' ? 'image/png' : 'image/jpeg', 0.88); if (src.length > 4.6e6) src = cv.toDataURL('image/jpeg', 0.8);
    mime = src.slice(5, src.indexOf(';'));
  }
  return { ref: 'img' + (++st.refN), mime, name: f.name || 'pasted picture', src, data: src.slice(src.indexOf(',') + 1), w, h };
}
async function attach(files) {
  if (!st.built) build();
  if (!st.open) setOpen(true);
  for (const f of files) {
    if (!okType(f)) { toast(`${f.name || 'That file'} cannot be sent. Use PNG, JPEG, WebP, GIF or a PDF page.`); continue; }
    if (nano() && f.type === 'application/pdf') { toast('Gemini Nano reads pictures, not PDF files. Attach a screenshot or a photo of the page, or choose Claude in Settings.'); continue; }
    try { const a = await prep(f); if (a.pages > 1) toast(`${a.name} has ${a.pages} pages. The whole PDF is sent, and each page adds to the cost.`); st.pending.push(a); }
    catch (e) { toast(e.message === 'decode' || e.message === 'read' ? `${f.name || 'That picture'} could not be read.` : e.message); }
  }
  drawAtt(); ta.focus();
}
function drawAtt() {
  attEl.textContent = '';
  st.pending.forEach((a, i) => {
    const c = el(`<span class="aip-chip">${a.src ? '<img alt="">' : '<b>PDF</b>'}<span class="nm"></span><button type="button" class="x" aria-label="Remove">×</button></span>`);
    if (a.src) c.querySelector('img').src = a.src;
    c.querySelector('.nm').textContent = a.name;
    c.querySelector('.x').addEventListener('click', () => { st.pending.splice(i, 1); drawAtt(); });
    attEl.append(c);
  });
}

// ---------- messages ----------
function scrollDown() { logEl.scrollTop = logEl.scrollHeight; }
function userMsg(text, atts) {
  const m = el(`<div class="am user"><div class="att"></div><div class="tx"></div></div>`);
  for (const a of atts) {
    if (a.src) { const im = el('<img alt="">'); im.src = a.src; im.title = a.ref + ': ' + a.name; m.querySelector('.att').append(im); }
    else { const s = el('<span class="pdf"></span>'); s.textContent = `PDF: ${a.name}${a.pages ? ` (${a.pages} ${a.pages === 1 ? 'page' : 'pages'})` : ''}`; m.querySelector('.att').append(s); }
  }
  m.querySelector('.tx').textContent = text || (atts.length ? '(no message)' : '');
  logEl.append(m); scrollDown();
}
function botMsg() {
  const m = el(`<div class="am bot"><span class="who" title="AI Assistant">${ICON.spark}</span><div class="tx"></div><div class="st"></div>
    <details class="acts" hidden><summary></summary><ol></ol></details>
    <div class="err" hidden></div><div class="ft"><button class="btn line" type="button" data-undo hidden>Undo AI changes</button><span class="use"></span></div></div>`);
  logEl.append(m); scrollDown();
  return { m, tx: m.querySelector('.tx'), st: m.querySelector('.st'), acts: m.querySelector('.acts'), err: m.querySelector('.err'), undo: m.querySelector('[data-undo]'), use: m.querySelector('.use'), ft: m.querySelector('.ft'), text: '' };
}
const VERB = { add_block: 'Adding', edit_block: 'Changing', move_block: 'Moving', delete_block: 'Deleting', evaluate: 'Checking the worksheet', get_result: 'Reading a result', get_worksheet: 'Reading the worksheet', get_syntax_guide: 'Reading the syntax guide', attach_source_image: 'Attaching the source picture' };
function drawActs(v, X) {
  const n = X.actions.length; v.acts.hidden = !n; if (!n) return;
  v.acts.querySelector('summary').textContent = `Changed the worksheet (${n} ${n === 1 ? 'change' : 'changes'})`;
  const ol = v.acts.querySelector('ol'); ol.textContent = '';
  for (const a of X.actions) {
    const li = el('<li><span class="op"></span> <code></code></li>');
    li.querySelector('.op').textContent = `${a.op} ${a.type}:`; li.querySelector('code').textContent = a.text;
    li.addEventListener('click', () => Cmd.flash([a.id])); ol.append(li);
  }
}
/** Claude's reply text: markdown, tables and math, drawn from parsed tokens, never from an HTML string. */
function draw(v) { v.tx.textContent = ''; if (CF) CF.render(v.text, v.tx); else { const p = document.createElement('p'); p.textContent = v.text; v.tx.append(p); } }
let paintQ = 0;
function paintText(v) { if (paintQ) return; paintQ = requestAnimationFrame(() => { paintQ = 0; draw(v); scrollDown(); }); }
function setBusy(on) {
  sendB.hidden = on; stopB.hidden = !on; st.busy = on; root.classList.toggle('busy', on);
  if (on) { stopAt = Date.now() + 500; stopB.disabled = true; setTimeout(() => { if (st.busy) stopB.disabled = false; }, 500); }
  for (const b of logEl.querySelectorAll('[data-undo], .bm-edit, .bm-ed button')) if (!b.dataset.done) b.disabled = on;
}

// ---------- undo: going back to before a reply also takes back every later reply ----------
function addUndo(t) {
  st.turns.push(t);
  t.v.undo.hidden = false; t.v.undo.disabled = false;
  t.v.undo.onclick = () => undoFrom(st.turns.indexOf(t));
}
function undoFrom(k) {
  if (st.busy || k < 0) return;
  const gone = st.turns.slice(k).filter(t => !t.done);
  if (!gone.length) return;
  let skipped = 0, edited = 0, did = 0;
  Cmd.begin();
  try {
    for (const t of gone.slice().reverse()) {
      if (t.kind === 'basic') {
        const here = t.ids.filter(id => Cmd.region(id));
        if (!here.length) continue;                                   // already taken back with the page's own Undo
        edited += t.ids.filter((id, i) => Cmd.region(id) && Cmd.region(id).src !== t.srcs[i]).length;
      }
      skipped += A.undoTurn(Cmd, t.log).skipped.length; did++;
    }
  } finally { Cmd.end(); }
  if (!did) { toast('These changes are no longer on the page (the page\'s own Undo took them back), so there was nothing to undo. Use the page\'s Undo and Redo.'); return; }
  gone.forEach((t, i) => {
    t.done = true; t.v.undo.dataset.done = '1'; t.v.undo.disabled = true;
    if (i === 0) t.v.undo.textContent = 'AI changes undone';
    else { t.v.undo.hidden = true; const s = el('<span class="muted">Changes undone.</span>'); t.v.ft.prepend(s); }
    closeEditor(t);
  });
  const claude = gone.filter(t => t.kind === 'claude').length;
  if (claude) st.note = claude === 1 ? '(I undid the worksheet changes from your previous reply.)' : `(I undid the worksheet changes from your last ${claude} replies.)`;
  toast(edited ? `Undone, with ${edited === 1 ? 'the edit you made' : `the ${edited} edits you made`} to those lines afterwards. Ctrl+Z brings ${edited === 1 ? 'it' : 'them'} back.`
    : skipped ? `Undone. ${skipped} ${skipped === 1 ? 'block you edited afterwards was' : 'blocks you edited afterwards were'} left as they are.`
    : gone.length > 1 ? `The changes from that reply and the ${gone.length - 1} after it were undone.` : 'The changes from that reply were undone.');
  refreshHints();
}

// ---------- one turn ----------
async function send() {
  if (st.busy) return;
  if (nano()) return sendBasic();
  if (!keys.has()) { showSetup(true, 'Add your Anthropic API key to start.'); return; }
  const text = ta.value.trim(), atts = st.pending.splice(0);
  if (!text && !atts.length) return;
  ta.value = ''; grow(); drawAtt();
  const ep = logEl.querySelector('.aip-empty'); if (ep) ep.remove();
  for (const a of atts) if (a.src) st.images.set(a.ref, { src: a.src, name: a.name, w: a.w, h: a.h });
  userMsg(text, atts);
  const note = st.note; st.note = '';
  const content = A.userContent({ text: (note ? note + '\n\n' : '') + text, mode: st.mode, attachments: atts, page: A.snapshot(Cmd.regions(), Cmd.evaluate()) });
  await run(botMsg(), content);
}
async function run(v, content) {
  const X = A.Executor(Cmd, { images: st.images }), usage = {}, gen = st.gen;
  st.ctrl = new AbortController(); setBusy(true); v.st.textContent = 'Sending…';
  let out = null, sep = false;
  Cmd.begin();                                      // everything this turn changes becomes one undo step
  try {
    out = await A.runTurn({
      fetchFn: (u, o) => window.fetch(u, o), key: keys.get(), model: st.model, messages: st.messages, content, usage, signal: st.ctrl.signal,
      exec: (name, input) => { const r = X.exec(name, input); if (r.ok && r.result && r.result.id && X.changed.has(r.result.id)) Cmd.flash([r.result.id]); drawActs(v, X); return r; },
      on: (type, d) => {
        if (type === 'text') { if (sep) { v.text += '\n\n'; sep = false; } v.text += d; paintText(v); v.st.textContent = ''; }
        else if (type === 'message') { if (v.text) sep = true; }
        else if (type === 'status') v.st.textContent = d.text || '';
        else if (type === 'tool_start') v.st.textContent = 'Working on the worksheet…';
        else if (type === 'tool') v.st.textContent = (VERB[d.name] || 'Working') + (d.input && d.input.type ? ' ' + d.input.type : '') + '…';
      },
    });
    if (out.limitHit) fail(v, `Stopped after ${A.MAX_TOOL_CALLS} worksheet actions in one message. Send "continue" to let it finish.`);
    else if (out.stop === 'max_tokens') fail(v, 'The reply reached its length limit. Send "continue" to let it finish.');
    else if (out.stop === 'refusal') fail(v, 'The model declined to answer this request.');
  } catch (e) {
    if (e.kind === 'abort') fail(v, 'Stopped.');
    else fail(v, A.scrub(e.message, keys.get()), e.kind);
  } finally {
    Cmd.end(); if (gen === st.gen) { st.ctrl = null; setBusy(false); } v.st.textContent = '';
    if (paintQ) { cancelAnimationFrame(paintQ); paintQ = 0; } draw(v);
    if (!v.text && !v.err.textContent && !X.actions.length) { v.tx.textContent = ''; v.tx.append(el('<p class="muted">No reply.</p>')); }
    drawActs(v, X);
    if (usage.requests) v.use.textContent = A.fmtUsage(usage);
    if (X.log.length && gen === st.gen) { Cmd.flash([...X.changed]); addUndo({ kind: 'claude', v, log: X.log, done: false }); refreshHints(); }
    scrollDown();
  }
}
function fail(v, msg, kind) {
  v.err.hidden = false; v.err.textContent = '';
  const p = el('<p></p>'); p.textContent = msg; v.err.append(p);
  if (kind === 'auth') { const b = el('<button class="btn line" type="button">Open AI Assistant settings</button>'); b.addEventListener('click', () => showSetup(true)); v.err.append(b); }
  const last = st.messages[st.messages.length - 1];
  if (kind && kind !== 'abort' && last && last.role === 'user') {
    const b = el('<button class="btn line" type="button">Try again</button>');
    b.addEventListener('click', () => { if (st.busy) return; if (!keys.has()) { showSetup(true); return; } b.remove(); run(botMsg(), []); });
    v.err.append(b);
  }
}
function newChat() {
  if (st.ctrl) st.ctrl.abort();
  st.gen++; st.ctrl = null;
  st.messages = []; st.images.clear(); st.refN = 0; st.pdfN = 0; st.pending = []; st.note = ''; st.turns = [];
  if (st.built) { setBusy(false); logEl.textContent = ''; drawAtt(); empty(); showSetup(!nano() && !keys.has()); }
}

// ================= the basic mode (Gemini Nano) =================
// What the basic mode wrote is tagged on the page: every block of one build has the same group id (ag) and, for
// givens and formulas, what the value is (al). A follow-up reads the group back from the page, so hand edits,
// reloads and undo are all seen as they are.
const stamp = g => parseInt(String(g).slice(1, 9), 36) || 0;
const newGroup = () => 'g' + Date.now().toString(36).padStart(8, '0') + Math.random().toString(36).slice(2, 5);
const strip = it => ({ type: it.type, name: it.name || '', value: Number(it.value) || 0, unit: it.unit || '', expr: it.expr || '', text: it.text || '', label: it.label || '' });
/** The basic-mode worksheet a follow-up changes: the latest one this chat built and did not undo, else the newest on the page. */
function currentBasic() {
  const present = new Set(Cmd.regions().map(r => r.ag).filter(Boolean));
  for (let i = st.turns.length - 1; i >= 0; i--) { const t = st.turns[i]; if (t.kind === 'basic' && !t.done && present.has(t.group)) return t; }
  let best = null; for (const g of present) if (!best || stamp(g) > stamp(best)) best = g;
  return best ? { kind: 'basic', group: best, form: null, ids: null, page: true } : null;
}
/**
 * The group as it is on the page now. Lines changed by hand are read back. A line that cannot be read (a typo that
 * no longer parses) falls back to what was built there, and is counted, so the reply can say it was replaced.
 */
function readBack(cur) {
  const regs = Cmd.regions().filter(r => r.ag === cur.group), built = new Map();
  if (cur.ids) cur.ids.forEach((id, i) => built.set(id, cur.form.items[i]));
  const items = [], lost = [], kept = [];
  for (const it of Basic.fromBlocks(regs)) {
    if (it.type !== 'raw') { items.push(strip(it)); continue; }
    const was = built.get(it.id);
    if (was) { lost.push(it.id); items.push(strip(was)); } else kept.push(it.id);   // nothing to put in its place: leave it as the user wrote it
  }
  return { form: { kind: 'worksheet', title: (cur.form && cur.form.title) || '', items }, lost, kept };
}
/** Write a form on the page: in place of the group `replace` (same spot, one undo step), or below everything. */
function buildForm(form, replace, keep = []) {
  const group = newGroup(), lines = [];
  for (const it of form.items) { const l = Basic.line(it); if (l) lines.push({ it, spec: { type: l.type, src: l.src, ag: group, ...(it.label && (it.type === 'given' || it.type === 'formula') ? { al: it.label } : {}) } }); }
  const log = [], before = Cmd.positions(), ids = [];
  // Lines kept as the user wrote them (they could not be read) go back to the same place among the new lines.
  const order = replace ? Cmd.regions().filter(r => r.ag === replace.group || keep.includes(r.id)) : [], keptAt = new Map();
  for (const id of keep) { const k = order.findIndex(r => r.id === id); if (k >= 0) keptAt.set(id, order.slice(0, k).filter(r => !keep.includes(r.id)).length); }
  Cmd.begin();
  try {
    let at = null;
    if (replace) {
      const old = Cmd.regions().filter(r => r.ag === replace.group && !keep.includes(r.id));
      if (old.length) at = { x: old[0].x, y: old[0].y };
      for (const r of old) { const copy = Cmd.remove(r.id); if (copy) log.push({ op: 'delete', id: r.id, copy }); }
    }
    let last;
    const NO = { room: false };                                          // Cmd.stack lays everything out afterwards
    const place = n => { for (const [id, k] of keptAt) if (k === n && Cmd.region(id)) { if (last) Cmd.move(id, last, NO); Cmd.edit(id, { ag: group }); last = id; } };
    lines.forEach((l, k) => {
      if (k > 0) place(k);
      const rg = k === 0 && at ? Cmd.addAt(l.spec, at.x, at.y, NO) : Cmd.add(l.spec, last, at ? NO : {});
      ids.push(rg.id); last = rg.id; log.push({ op: 'add', id: rg.id });   // no src: undo takes the whole group away, edited or not, and puts back what it replaced
    });
    for (const [id, k] of keptAt) if (k >= lines.length && Cmd.region(id)) { if (last) Cmd.move(id, last, NO); Cmd.edit(id, { ag: group }); last = id; }
    Cmd.stack(Cmd.regions().filter(r => r.ag === group).map(r => r.id));
    const now = Cmd.positions(), from = {}, to = {};
    for (const id in before) if (now[id] && (now[id].x !== before[id].x || now[id].y !== before[id].y)) { from[id] = before[id]; to[id] = now[id]; }
    if (Object.keys(from).length) log.push({ op: 'move', from, to });
  } finally { Cmd.end(); }
  Cmd.evaluate();
  return { group, ids, log, srcs: ids.map(id => (Cmd.region(id) || {}).src), form: { ...form, items: lines.map(l => l.it) } };
}
const OUT = {
  first: 'This is outside what the basic mode can do. It writes the givens, formulas, results and checks of one calculation, and iCalPad computes them. Choose Claude in Settings for it.',
  change: 'That change is outside what the basic mode can do, so the worksheet is unchanged. Choose Claude in Settings for it.',
};
const abortable = (p, signal) => new Promise((res, rej) => {
  const stop = () => rej(Object.assign(new Error('Stopped.'), { name: 'AbortError' }));
  if (signal.aborted) return stop();
  signal.addEventListener('abort', stop, { once: true });
  p.then(res, rej);
});
async function sendBasic() {
  const text = ta.value.trim(), atts = st.pending.slice();
  if (!text && !atts.length) return;
  let s = Nano.state();
  if (s !== 'available') s = await Nano.check();          // a download may have finished since the card was drawn
  if (s !== 'available') {
    toast(s === 'downloading' ? 'Gemini Nano is still downloading. Your message is kept: send it when the download ends.' : 'Gemini Nano is not ready on this computer. See the card above the chat.');
    Nano.check(); paintNano(); return;
  }
  if (atts.some(a => !a.src)) { toast('Gemini Nano reads pictures, not PDF files. Remove the PDF, or choose Claude in Settings.'); return; }
  if (text.length > NANO_MAX) { toast(`That message is ${text.length.toLocaleString('en-US')} characters. Gemini Nano takes up to ${NANO_MAX.toLocaleString('en-US')}. Shorten it, or choose Claude in Settings.`); return; }
  st.pending = []; ta.value = ''; grow(); drawAtt();
  const ep = logEl.querySelector('.aip-empty'); if (ep) ep.remove();
  userMsg(text, atts);
  await runBasic(text, atts.filter(a => a.src));
}
/** One basic-mode request: read it (or the change), check it in code, build it at once, and report. */
/** Unit names that a variable on the page hides for lines written at this group's place (m := 1200 kg hides m). */
function hiddenUnits(group) {
  const regs = Cmd.regions(), res = Cmd.evaluate(), at = group ? regs.findIndex(r => r.ag === group) : regs.length, out = new Set();
  for (const r of regs.slice(0, at < 0 ? regs.length : at)) { if (r.ag === group) continue; const x = res.get(r.id); if (x && x.name && unitOk(x.name) && !/[^A-Za-z]/.test(x.name)) out.add(x.name); }
  return out;
}
async function runBasic(text, atts, v = botMsg()) {
  const gen = st.gen, mine = () => gen === st.gen;
  // A follow-up starts from the worksheet as it is on the page now (hand edits included).
  const cur = currentBasic(), now = cur ? readBack(cur) : null, fresh = !cur || Basic.isNewRequest(text, atts.length > 0, now.form);
  // Checks that need no model come first, so the user does not wait for an answer that cannot be used.
  if (!atts.length && Basic.outOfScope(text)) return say(v, fresh ? OUT.first : OUT.change);
  const ctrl = st.ctrl = new AbortController(); setBusy(true);
  v.st.textContent = fresh ? 'Gemini Nano is reading your request on this computer…' : 'Gemini Nano is making the change on this computer…';
  const t0 = performance.now();
  try {
    const before = fresh ? null : now;
    const request = Basic.normalizeUnits(text);
    let res;
    if (fresh) res = Basic.finishFirst(await abortable(Nano.ask(request || 'Write the worksheet for the calculation in this picture.', atts.map(a => dataBlob(a.src)), ctrl.signal), ctrl.signal), { hidden: hiddenUnits(null) });
    else res = Basic.finishCorrection(before.form, await abortable(Nano.ask(Basic.correctionPrompt(before.form, request), [], ctrl.signal), ctrl.signal), text, { hidden: hiddenUnits(cur.group) });
    if (!mine()) return;
    const secs = (performance.now() - t0) / 1000;
    v.use.textContent = `Gemini Nano on this computer, ${secs.toFixed(1)} s`;
    if (!res) { retry(v, 'Gemini Nano did not return a worksheet. Try again, or say it in other words.', text, atts); return; }
    if (res.form.kind === 'not_supported') return say(v, fresh ? OUT.first : OUT.change);
    if (!res.form.items.length) return say(v, 'Gemini Nano did not find a calculation in this. Say what to compute, with the values and their units.');
    const changed = before ? Basic.changes(before.form, res.form) : [];
    if (before && !changed.length) return say(v, res.notes.length ? res.notes.join(' ') : `I did not find a change to make in "${text.slice(0, 160)}". Say what to change, such as a new value with its unit, "remove the check" or "rename L to L_span".`);
    const handEdits = !fresh && cur.form ? Basic.changes(cur.form, before.form) : [];
    v.st.textContent = fresh ? 'Writing the worksheet…' : 'Changing the worksheet…';
    const b = buildForm(res.form, fresh ? null : cur, before ? before.kept : []);
    const t = { kind: 'basic', v, log: b.log, done: false, group: b.group, ids: b.ids, srcs: b.srcs, form: b.form, request: text, picture: atts.length > 0, fresh, changed, dropped: res.dropped, notes: res.notes, handEdits, lost: before ? before.lost.length : 0, kept: before ? before.kept.length : 0,
      prevForm: before && before.form, builtForm: cur && cur.form, baseSources: cur && cur.sources };
    addUndo(t); report(t); Cmd.flash(b.ids);
  } catch (e) {
    if (!mine()) return;
    if (ctrl.signal.aborted || (e && e.name === 'AbortError')) say(v, 'Stopped.');
    else retry(v, 'Gemini Nano could not answer: ' + A.scrub(e && e.message || String(e)).slice(0, 300), text, atts);
  } finally {
    if (mine()) { st.ctrl = null; setBusy(false); v.st.textContent = ''; refreshHints(); scrollDown(); }
  }
}
function say(v, msg) { v.tx.textContent = ''; const p = document.createElement('p'); p.textContent = msg; v.tx.append(p); v.st.textContent = ''; scrollDown(); }
function retry(v, msg, text, atts) {
  v.err.hidden = false; v.err.textContent = '';
  const p = document.createElement('p'); p.textContent = msg; v.err.append(p);
  const b = el('<button class="btn line" type="button">Try again</button>');
  b.addEventListener('click', () => { if (st.busy) return; v.m.remove(); runBasic(text, atts); });
  v.err.append(b);
}
/** A table of rows [[cells…]] with a header, built from text nodes. */
function table(label, head, rows, cls) {
  const wrap = document.createElement('div'); wrap.className = 'bm-tw';
  const t = document.createElement('table'); t.className = 'bm-t' + (cls ? ' ' + cls : ''); t.setAttribute('aria-label', label);
  const tr = document.createElement('tr'); for (const h of head) { const th = document.createElement('th'); th.scope = 'col'; th.textContent = h; tr.append(th); }
  const thead = document.createElement('thead'); thead.append(tr); t.append(thead);
  const tb = document.createElement('tbody');
  for (const r of rows) { const row = document.createElement('tr'); for (const c of r) { const td = document.createElement('td'); if (c instanceof Node) td.append(c); else td.textContent = c; row.append(td); } tb.append(row); }
  t.append(tb); wrap.append(t); return wrap;
}
const line = (text, cls) => { const p = document.createElement('p'); if (cls) p.className = cls; p.textContent = text; return p; };
/**
 * Where each value of a build came from. A first request: read from the message or the picture, or assumed.
 * A change: the message or the editor for the values it changed, the user's own edit on the page, or what it was before
 * (so a value assumed in the first reply stays marked "assumed").
 */
function sourcesOf(t) {
  if (t.fresh) return Object.fromEntries(Basic.describe(t.form, t.request, t.picture).map(r => [r.name, r.source]));
  const out = {}, giv = f => (f ? f.items.filter(i => i.type === 'given') : []), prev = giv(t.prevForm), built = giv(t.builtForm), base = t.baseSources || {};
  for (const g of giv(t.form)) {
    let p = prev.find(i => i.name === g.name), was = p && p.name;
    if (!p) { p = prev.find(i => i.value === g.value && i.unit === g.unit && !t.form.items.some(j => j.name === i.name)); was = p && p.name; }   // renamed
    const b = built.find(i => i.name === was);
    // Changed by this reply: from the message when it names the value (or holds it), else the model chose it.
    if (!p || p.value !== g.value || p.unit !== g.unit) out[g.name] = t.edit ? 'you typed it' : (Basic.mentions(t.request, g) || Basic.describe({ items: [g] }, t.request, false)[0].source === 'read') ? 'your message' : 'assumed';
    else if (b && (b.value !== p.value || b.unit !== p.unit)) out[g.name] = 'your edit on the page';
    else out[g.name] = base[was] || 'unchanged';
  }
  return out;
}
/** The reply of a basic-mode build: what changed, what was read and assumed, what iCalPad computed. */
function report(t) {
  const v = t.v; v.tx.textContent = '';
  const res = Basic.results(t.form, { regions: Cmd.regions(), ids: t.ids });
  const bad = res.filter(r => r.err), good = res.filter(r => !r.err);
  v.tx.append(line(t.edit ? 'Rebuilt with your values. iCalPad computed the results below.'
    : t.fresh ? 'Written on the worksheet. iCalPad computed the results below.' : 'Changed the worksheet in place. iCalPad computed the results below.'));
  if (t.changed.length) {
    const box = document.createElement('div'); box.className = 'bm-chg'; box.append(line(t.changed.length === 1 ? 'Changed:' : 'Changes:', 'bm-h'));
    const ul = document.createElement('ul'); for (const c of t.changed) { const li = document.createElement('li'); li.textContent = c; ul.append(li); } box.append(ul); v.tx.append(box);
  }
  if (t.handEdits && t.handEdits.length) v.tx.append(line('Your edits on the page were kept: ' + t.handEdits.join('; ') + '.', 'muted'));
  if (t.kept) v.tx.append(line(`${t.kept === 1 ? 'One line you edited by hand could not be read, so it was' : `${t.kept} lines you edited by hand could not be read, so they were`} left on the page as you wrote ${t.kept === 1 ? 'it' : 'them'}.`, 'aip-warn'));
  if (t.lost) v.tx.append(line(`${t.lost === 1 ? 'One line you edited by hand could not be read, so it was' : `${t.lost} lines you edited by hand could not be read, so they were`} replaced. Undo AI changes brings ${t.lost === 1 ? 'it' : 'them'} back.`, 'aip-warn'));
  t.sources = sourcesOf(t);
  const rows = Basic.describe(t.form, '', false).map(r => ({ ...r, source: r.kind === 'given' ? t.sources[r.name] || 'unchanged' : r.source })).map(r => {
    const name = document.createElement('span'); name.className = 'bm-n'; name.textContent = r.name;
    const cell = document.createDocumentFragment(); cell.append(name); if (r.label) { const lb = document.createElement('span'); lb.className = 'bm-lb'; lb.textContent = r.label; cell.append(lb); }
    const src = r.source === 'assumed' ? Object.assign(document.createElement('span'), { className: 'bm-tag', textContent: 'assumed' }) : r.source;
    return [cell, r.kind === 'formula' ? Object.assign(document.createElement('code'), { textContent: r.value }) : r.value, src];
  });
  if (rows.length) { v.tx.append(line(t.fresh ? 'What Gemini Nano read, and what it assumed:' : 'The values now:', 'bm-h')); v.tx.append(table('What Gemini Nano read and what was assumed', ['Name', 'Value', 'From'], rows)); }
  if (good.length) { v.tx.append(line('Results computed by iCalPad:', 'bm-h')); v.tx.append(table('Results computed by iCalPad', ['Quantity', 'Result'], good.map(r => [Object.assign(document.createElement('code'), { textContent: r.what }), r.value === 'NG' ? Object.assign(document.createElement('b'), { className: 'bm-ng', textContent: 'NG' }) : r.value === 'OK' ? Object.assign(document.createElement('b'), { className: 'bm-ok', textContent: 'OK' }) : r.value ? Basic.pretty(r.value) : Object.assign(document.createElement('span'), { className: 'bm-ng', textContent: 'not computed' })]), 'bm-res')); }
  if (bad.length) v.tx.append(line('iCalPad could not compute: ' + bad.map(r => `${r.what} (${r.err})`).join('; ') + '. The line is marked on the worksheet.', 'aip-warn'));
  if (t.dropped && t.dropped.length) v.tx.append(line('Left out: ' + t.dropped.map(d => `${d.item.name || d.item.expr || d.item.text || d.item.type} (${d.reason})`).join('; ') + '.', 'muted'));
  if (t.notes && t.notes.length) v.tx.append(line(t.notes.join(' '), 'muted'));
  const hint = document.createElement('p'); hint.className = 'bm-hint';
  hint.append('Type a change below, such as a new value with its unit, "remove the check" or "rename L to L_span", or ');
  const ed = document.createElement('button'); ed.type = 'button'; ed.className = 'linkbtn bm-edit'; ed.textContent = 'edit the values'; ed.addEventListener('click', () => openEditor(t));
  hint.append(ed, '.'); v.tx.append(hint); t.hint = hint;
  scrollDown();
}
/** Only the latest worksheet still on the page offers "edit the values"; an open editor of an older one closes. */
function refreshHints() {
  const cur = currentBasic();
  for (const t of st.turns) if (t.kind === 'basic' && t.hint) {
    const latest = t === cur && !t.done; t.hint.hidden = !latest;
    if (!latest) closeEditor(t);
  }
  placeholder();
}
function closeEditor(t) { if (t.editor) { t.editor.remove(); t.editor = null; if (t.hint) t.hint.hidden = !(t === currentBasic() && !t.done); } }
const unitOk = u => { if (!u) return true; try { Core.unitInfo(u); return true; } catch (e) { return false; } };
const sameKind = (a, b) => { try { return Core.unitInfo(a || '1').d.join() === Core.unitInfo(b || '1').d.join(); } catch (e) { return false; } };
/** The values of the latest worksheet in a small form: change them, then Rebuild (a new reply with its own undo). */
function openEditor(t) {
  if (st.busy || t.editor) return;
  const now = readBack(t).form, givens = now.items.filter(i => i.type === 'given');
  if (!givens.length) { toast('This worksheet has no values to edit. Type a change instead.'); return; }
  const f = document.createElement('form'); f.className = 'bm-ed'; f.setAttribute('aria-label', 'The values of the worksheet');
  const fields = givens.map(g => {
    const row = document.createElement('label'); row.className = 'bm-f';
    const nm = document.createElement('span'); nm.className = 'bm-n'; nm.textContent = g.name; row.append(nm);
    const num = document.createElement('input'); num.type = 'number'; num.step = 'any'; num.value = String(g.value); num.setAttribute('aria-label', `Value of ${g.name}`);
    const un = document.createElement('input'); un.type = 'text'; un.value = g.unit; un.className = 'bm-u'; un.spellcheck = false; un.setAttribute('aria-label', `Unit of ${g.name}`); un.placeholder = 'unit';
    row.append(num, un);
    if (g.label) { const lb = document.createElement('span'); lb.className = 'bm-lb'; lb.textContent = g.label; row.append(lb); }
    f.append(row); return { g, num, un };
  });
  const msg = document.createElement('p'); msg.className = 'aip-warn'; msg.hidden = true; f.append(msg);
  const row = document.createElement('div'); row.className = 'aip-btns';
  const go = el('<button class="btn solid" type="submit">Rebuild</button>'), no = el('<button class="btn line" type="button">Cancel</button>');
  row.append(go, no); f.append(row);
  no.addEventListener('click', () => closeEditor(t));
  f.addEventListener('submit', e => {
    e.preventDefault();
    if (st.busy || t !== currentBasic()) { closeEditor(t); return; }
    const edits = [];
    for (const x of fields) {
      const val = Number(x.num.value), unit = Basic.normalizeUnits(x.un.value.trim());
      if (x.num.value.trim() === '' || !Number.isFinite(val)) { msg.hidden = false; msg.textContent = `Type a number for ${x.g.name}.`; x.num.focus(); return; }
      if (!unitOk(unit)) { msg.hidden = false; msg.textContent = `iCalPad does not know the unit "${unit}" for ${x.g.name}.`; x.un.focus(); return; }
      if (unit !== x.g.unit && !sameKind(unit, x.g.unit)) { msg.hidden = false; msg.textContent = `${unit || 'No unit'} is not the same kind of unit as ${x.g.unit || 'no unit'} for ${x.g.name}.`; x.un.focus(); return; }
      if (val !== x.g.value || unit !== x.g.unit) edits.push({ name: x.g.name, value: val, unit });
    }
    closeEditor(t);
    if (!edits.length) { toast('No values were changed.'); return; }
    rebuildWith(t, edits);
  });
  t.hint.hidden = true; t.hint.after(f); t.editor = f; fields[0].num.focus(); scrollDown();
}
/** Rebuild the latest worksheet with values typed into its editor, starting from the page as it is now. */
function rebuildWith(t, edits) {
  const before = readBack(t), form = JSON.parse(JSON.stringify(before.form)), gone = [];
  for (const e of edits) { const g = form.items.find(i => i.type === 'given' && i.name === e.name); if (g) { g.value = e.value; g.unit = e.unit; } else gone.push(e.name); }
  if (gone.length) toast(`${gone.join(', ')} ${gone.length === 1 ? 'is' : 'are'} no longer on the page, so ${gone.length === 1 ? 'that value was' : 'those values were'} not used.`);
  const checked = Basic.check(form, { hidden: hiddenUnits(t.group) }), changed = Basic.changes(before.form, checked.form);
  if (!changed.length) { if (!gone.length) toast('No values were changed.'); return; }
  const v = botMsg(), handEdits = t.form ? Basic.changes(t.form, before.form) : [];
  const b = buildForm(checked.form, t, before.kept);
  const nt = { kind: 'basic', v, log: b.log, done: false, group: b.group, ids: b.ids, srcs: b.srcs, form: b.form, kept: before.kept.length, request: '', picture: false, fresh: false, edit: true, changed, dropped: checked.dropped, notes: checked.notes, handEdits, lost: before.lost.length,
    prevForm: before.form, builtForm: t.form, baseSources: t.sources };
  addUndo(nt); report(nt); Cmd.flash(b.ids); refreshHints();
}

// ---------- the toolbar button ----------
const top = document.querySelector('.top'), ex = document.getElementById('b-ex');
if (top && ex && !document.getElementById('b-ai')) {
  const b = el(`<button class="btn wide-only" id="b-ai" type="button" aria-pressed="false" title="AI Assistant (optional: Claude with your own Anthropic key, or Gemini Nano on this computer)">${ICON.spark}AI Assistant</button>`);
  b.addEventListener('click', () => setOpen(!st.open)); ex.before(b);
}
P.ai = {
  isOpen: () => st.open, open: () => setOpen(true), toggle: () => setOpen(!st.open), attach,
  openSettings: () => { setOpen(true); showSetup(true); },
};
})();
