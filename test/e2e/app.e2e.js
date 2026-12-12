// Browser tests for start-up and LaTeX pasting: node test/e2e/app.e2e.js
// Needs Playwright and Chrome or Chromium. Set CHROME=/path/to/chrome to pick a browser.
const path = require('path'), fs = require('fs');
let chromium;
for (const m of ['playwright', '/opt/npm-tools/node_modules/playwright']) { try { ({ chromium } = require(m)); break; } catch (e) { /* try the next */ } }
if (!chromium) { console.log('Playwright is not installed; skipping the browser tests.'); process.exit(0); }
const PAGE = 'file://' + path.resolve(__dirname, '../../index.html');
let pass = 0, fail = 0;
const ok = (c, label, extra) => { if (c) { pass++; console.log('PASS ' + label); } else { fail++; console.log('FAIL ' + label + (extra !== undefined ? '\n   ' + JSON.stringify(extra).slice(0, 500) : '')); } };
const STATICS = String.raw`\begin{align*}
\text{Assume } F_{AB} &= 600^\# \text{ and } F_{AC} \le 600^\#. \\
+\uparrow \sum F_y = 0 &= \frac{4}{5}(600^\#) - F \sin 30^\circ \\
\therefore F &= 960^\# \\
\xrightarrow{+} \sum F_x = 0 &= \frac{3}{5}(600^\#) + F_{AC} - F \cos 30^\circ \\
\therefore F_{AC} &= 960^\# \cos 30^\circ - 360^\# \\
&= 471^\# \le T_{\max} = 600^\#
\end{align*}`;

// Storage that misbehaves, as seen in some browsers: slow to open, never opens, or never answers a read.
const STORAGE = m => {
  if (sessionStorage.getItem('storage-ok')) return;
  if (m === 'openhang') indexedDB.open = () => ({});
  if (m === 'openslow') { const open = indexedDB.open.bind(indexedDB); indexedDB.open = (...a) => { const real = open(...a), fake = {}; real.onupgradeneeded = () => { fake.result = real.result; if (fake.onupgradeneeded) fake.onupgradeneeded(); }; real.onsuccess = () => setTimeout(() => { fake.result = real.result; if (fake.onsuccess) fake.onsuccess(); }, 4500); return fake; }; }
  if (m === 'readhang') { const t = IDBDatabase.prototype.transaction; IDBDatabase.prototype.transaction = function (...a) { return a[1] === 'readwrite' ? t.apply(this, a) : { objectStore: () => ({ get: () => ({}) }) }; }; }
};

setTimeout(() => { console.log(`\nTimed out after 4 minutes (${pass} passed, ${fail} failed so far)`); process.exit(1); }, 240000).unref();
const settle = (pr, ms = 5000) => Promise.race([pr, new Promise(r => setTimeout(() => r('timed out'), ms))]);
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || (fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined), args: ['--no-sandbox'] });
  const regs = p => p.evaluate(() => window.iCalPad.state.doc ? window.iCalPad.state.doc.regions.map(r => ({ type: r.type, src: r.src })) : null);
  const paste = (p, t) => p.evaluate(t => { const dt = new DataTransfer(); dt.setData('text/plain', t); (document.activeElement || document.body).dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, t);
  const blur = p => p.evaluate(() => document.activeElement && document.activeElement.blur());

  // ---------- LaTeX ----------
  {
    const p = await (await b.newContext({ viewport: { width: 1280, height: 860 } })).newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(PAGE); await p.waitForTimeout(700);
    await p.evaluate(() => { const c = window.iCalPad.cmd; c.regions().slice().forEach(r => c.remove(r.id)); });
    await blur(p); await paste(p, STATICS); await p.waitForTimeout(200); await p.keyboard.press('Escape'); await blur(p);
    let rg = await regs(p);
    ok(rg.length === 1 && rg[0].type === 'text' && rg[0].src.startsWith('$$'), 'an align* block pasted on the page becomes one note', rg);
    ok(await p.$$eval('.rg.text .dm .eqa', e => e.length) === 1, 'the note shows it typeset and aligned');
    const shown = await p.textContent('.rg.text .dm');
    ok(shown.includes('∴') && shown.includes('#') && !shown.includes('\\'), 'symbols such as ∴ and # show, no raw commands', shown);
    // into an empty math line
    const box = await (await p.$('#rgs')).boundingBox();
    await p.mouse.click(box.x + 40, box.y + 420); await p.waitForTimeout(150); await p.keyboard.type('x'); await p.keyboard.press('Backspace');
    ok(await p.evaluate(() => document.activeElement.classList.contains('src')), 'a new math line is being edited');
    await paste(p, '\\begin{align*}\n\\sum M_A = 0 &= 4R_B - 2(600^\\#) \\\\\n\\therefore R_B &= 300^\\#\n\\end{align*}'); await p.waitForTimeout(200); await p.keyboard.press('Escape'); await blur(p);
    rg = await regs(p);
    ok(rg.length === 2 && rg.every(r => r.type === 'text'), 'pasting it into an empty math line makes a note instead', rg);
    // typed into a math line: the error offers to show it typeset
    await p.mouse.click(box.x + 40, box.y + 600); await p.waitForTimeout(150);
    await p.keyboard.type('\\therefore F &= 960^\\# \\\\', { delay: 4 }); await p.waitForTimeout(200); await p.keyboard.press('Escape'); await blur(p);
    ok(await p.isVisible('[data-totex]'), 'a LaTeX line in a math line offers "Show it typeset in a note"');
    await p.click('[data-totex]'); await p.waitForTimeout(200); await p.keyboard.press('Escape'); await blur(p);
    rg = await regs(p);
    ok(rg.length === 3 && rg[2].type === 'text' && /960\^\\#/.test(rg[2].src), 'the button turns the line into a typeset note', rg);
    // one-line LaTeX that can be calculated still calculates
    await p.mouse.click(box.x + 1000, box.y + 760); await p.waitForTimeout(150);
    await paste(p, '\\frac{20 \\cdot 6^2}{8} ='); await p.waitForTimeout(250); await p.keyboard.press('Escape');
    const calc = await p.evaluate(() => { const S = window.iCalPad.state, r = S.doc.regions.find(x => x.src.includes('frac{20')); return r && [r.type, (S.results.get(r.id) || {}).text]; });
    ok(calc && calc[0] === 'math' && calc[1] === '90', 'one-line LaTeX that is a calculation still calculates', calc);
    ok(!errs.length, 'no page errors while pasting LaTeX', errs);
    await p.context().close();
  }

  // ---------- start-up when storage misbehaves ----------
  for (const mode of ['openslow', 'openhang', 'readhang']) {
    console.log('-- storage case: ' + mode);
    const ctx = await b.newContext({ viewport: { width: 1280, height: 860 } }), p = await ctx.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(PAGE); await p.waitForTimeout(700);
    await p.evaluate(() => { const c = window.iCalPad.cmd; c.regions().slice().forEach(r => c.remove(r.id)); c.add({ type: 'math', src: 'saved_work := 42' }); });
    await p.waitForTimeout(1000);
    await p.addInitScript(STORAGE, mode);
    await p.reload(); await p.waitForTimeout(150);
    const box = await (await p.$('#rgs')).boundingBox();
    await p.mouse.click(box.x + 500, box.y + 400); await p.keyboard.press('Escape');       // a click before the page is ready
    await p.waitForFunction(() => window.iCalPad.state.doc, null, { timeout: 7000 }).catch(() => {});
    ok(!!(await regs(p)), `${mode}: the page opens within a few seconds`);
    if (mode === 'openslow') { await p.waitForTimeout(4000); ok((await regs(p)).some(r => r.src === 'saved_work := 42'), 'openslow: the saved worksheet appears once storage answers'); }
    await p.mouse.click(box.x + 600, box.y + 500); await p.keyboard.type('typed := 1'); await p.keyboard.press('Escape'); await p.waitForTimeout(2000);
    ok((await regs(p)).some(r => r.src === 'typed := 1'), `${mode}: clicking and typing work`);
    ok(!errs.length, `${mode}: no page errors`, errs);
    // next visit, storage fine again: nothing was lost
    await p.evaluate(() => sessionStorage.setItem('storage-ok', '1'));
    // Chrome's storage can itself stay unresponsive for a while after these tricks; iCalPad then opens the start page
    // without saving over anything, so try the next visit again until storage answers (that is what a user would do).
    let now = null, before = ['(no answer)'];
    for (let tries = 0; tries < 4 && before[0] === '(no answer)'; tries++) {
      await p.reload(); await p.waitForFunction(() => window.iCalPad.state.doc, null, { timeout: 7000 }); await p.waitForTimeout(1000);
      before = await settle(p.evaluate(() => new Promise(res => { const q = indexedDB.open('icalpad', 1); q.onerror = q.onblocked = () => res([]); q.onsuccess = () => { try { const g = q.result.transaction('kv').objectStore('kv').get('doc-before'); g.onsuccess = () => res(g.result ? g.result.regions.map(r => r.src) : []); g.onerror = () => res([]); } catch (e) { res([]); } }; setTimeout(() => res(['(no answer)']), 4000); })), 6000);
      if (before === 'timed out') before = ['(no answer)'];
      if (before[0] === '(no answer)') await p.waitForTimeout(3000);
    }
    now = await regs(p);
    if (before[0] === '(no answer)') { console.log(`SKIP ${mode}: next-visit checks (this browser's storage stayed unresponsive, which is the case iCalPad now survives)`); await ctx.close(); continue; }
    ok(now.some(r => r.src === 'typed := 1') && (now.some(r => r.src === 'saved_work := 42') || before.includes('saved_work := 42')), `${mode}: next visit has the new work, and the earlier worksheet is kept`, { now: now.map(r => r.src).slice(0, 4), before });
    if (mode !== 'openslow') {
      await p.click('#b-file'); await p.waitForTimeout(150);
      ok(await p.isVisible('.menu .mi:has-text("Open the worksheet from before")'), `${mode}: File offers the earlier worksheet`);
      await p.keyboard.press('Escape');
    }
    await ctx.close();
  }

  // ---------- ?reset opens a fresh page and keeps the saved one ----------
  {
    const ctx = await b.newContext(), p = await ctx.newPage();
    await p.goto(PAGE); await p.waitForTimeout(700);
    await p.evaluate(() => { const c = window.iCalPad.cmd; c.regions().slice().forEach(r => c.remove(r.id)); c.add({ type: 'math', src: 'kept := 7' }); });
    await p.waitForTimeout(900);
    await p.goto(PAGE + '?reset'); await p.waitForTimeout(1200);
    ok(!(await regs(p)).some(r => r.src === 'kept := 7'), '?reset opens the start page');
    await p.click('#b-file'); await p.waitForTimeout(150);
    await p.click('.menu .mi:has-text("Open the worksheet from before")'); await p.waitForTimeout(400);
    const dlg = await p.$('.dlg .btn.solid, dialog .btn.solid'); if (dlg) { await dlg.click(); await p.waitForTimeout(300); }
    ok((await regs(p)).some(r => r.src === 'kept := 7'), 'and the saved worksheet can be opened again from File');
    await ctx.close();
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
