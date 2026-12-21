// Browser tests for the AI Assistant with Gemini Nano (Chrome's built-in model): node test/e2e/nano.e2e.js
// Chrome's Prompt API is replaced by a stand-in (window.LanguageModel, installed before the page loads): nothing is
// downloaded and no model runs. The stand-in records what it was asked and answers with a form, as a small model might,
// including mistakes the code must catch (changing a value it was not asked to change, invalid JSON, errors).
const path = require('path');
let chromium;
for (const m of ['playwright', '/opt/npm-tools/node_modules/playwright']) { try { ({ chromium } = require(m)); break; } catch (e) { /* try the next */ } }
if (!chromium) { console.log('Playwright is not installed; skipping the browser tests.'); process.exit(0); }
const PAGE = 'file://' + path.resolve(__dirname, '../../index.html');
let pass = 0, fail = 0;
const ok = (c, label, extra) => { if (c) { pass++; console.log('PASS ' + label); } else { fail++; console.log('FAIL ' + label + (extra !== undefined ? '\n   ' + JSON.stringify(extra).slice(0, 600) : '')); } };

/* The stand-in. availability: what Chrome would say ('available', 'downloadable', 'unavailable'), or null for a browser
   without the API. window.__nano.mode changes how it answers: 'ok', 'throw', 'junk', 'slow'. */
function standIn(avail) {
  const I = (type, o) => Object.assign({ type, name: '', value: 0, unit: '', expr: '', text: '', label: '' }, o);
  const BEAM = { kind: 'worksheet', title: 'Beam', items: [
    I('heading', { text: 'Simply supported beam' }),
    I('given', { name: 'w', value: 12, unit: 'kN/m', label: 'uniform load' }), I('given', { name: 'L', value: 6, unit: 'm', label: 'span' }),
    I('given', { name: 'E', value: 200, unit: 'GPa', label: 'elastic modulus' }), I('given', { name: 'I', value: 80000000, unit: 'mm^4', label: 'second moment of area' }),
    I('formula', { name: 'M_max', expr: 'w*L^2/8', label: 'largest moment' }), I('result', { expr: 'M_max', unit: 'kN*m' }),
    I('formula', { name: 'delta', expr: '5*w*L^4/(384*E*I)', label: 'midspan deflection' }), I('result', { expr: 'delta', unit: 'mm' }),
    I('check', { expr: 'delta <= L/360' })] };
  const CIRCLE = { kind: 'worksheet', title: 'Circle', items: [I('given', { name: 'r', value: 5, unit: 'cm', label: 'radius' }), I('formula', { name: 'A', expr: 'pi*r^2', label: 'area' }), I('result', { expr: 'A', unit: 'cm^2' })] };
  const PROJ = { kind: 'worksheet', title: 'Projectile', items: [I('given', { name: 'v0', value: 20, unit: 'm/s', label: 'launch speed' }), I('given', { name: 'theta', value: 35, unit: 'deg', label: 'launch angle' }),
    I('given', { name: 'g', value: 9.81, unit: 'm/s^2', label: 'gravity' }), I('formula', { name: 'R', expr: 'v0^2*sin(2*theta)/g', label: 'range' }), I('result', { expr: 'R', unit: 'm' })] };
  const w = window;
  w.__nano = { availability: avail, mode: 'ok', asked: [], images: 0, creates: 0, clones: 0, destroys: 0, system: '', schema: null, options: null };
  if (avail === null) { try { delete w.LanguageModel; } catch (e) { /* not there */ } w.LanguageModel = undefined; return; }   // this Chrome may have the real API
  const answer = (text) => {
    const cur = text.match(/^This is the form of the current worksheet:\n(.*)$/m);
    if (cur) {                                               // a follow-up: change the form as a small model might
      const f = JSON.parse(cur[1]), ask = (text.match(/The user asks for this change: "([\s\S]*)"\n/) || [])[1] || '';
      const giv = n => f.items.find(i => i.type === 'given' && i.name === n);
      const num = ask.match(/(\d+(?:\.\d+)?)\s*(m|kN\/m|ft)\b/);
      if (/span/i.test(ask) && num && giv('L')) { giv('L').value = Number(num[1]); if (giv('w')) giv('w').value = 99; }   // 99: a value it was not asked to change
      else if (/load/i.test(ask) && num && giv('w')) { giv('w').value = Number(num[1]); if (giv('E')) { giv('E').value = 0; giv('E').unit = ''; } }   // blanks another value
      else if (/shear/i.test(ask)) f.items.push(I('formula', { name: 'V', expr: 'w*L/2', label: 'end shear' }), I('result', { expr: 'V', unit: 'kN' }));
      return f;                                              // "remove …", "rename …": it changes nothing; code reads those from the message
    }
    if (/plot|essay/i.test(text)) return { kind: 'not_supported', title: '', items: [] };
    if (/circle/i.test(text)) return CIRCLE;
    if (/beam|span/i.test(text)) return BEAM;
    return PROJ;
  };
  const session = {
    async clone() { w.__nano.clones++; const c = Object.create(session); c.destroy = () => { w.__nano.destroys++; }; return c; },
    destroy() { w.__nano.baseDestroyed = true; },
    async prompt(msgs, opts) {
      const content = msgs[0].content, text = content.find(c => c.type === 'text').value;
      w.__nano.asked.push(text); w.__nano.images += content.filter(c => c.type === 'image' && c.value instanceof Blob).length; w.__nano.schema = opts && opts.responseConstraint;
      const wait = w.__nano.mode === 'slow' ? 4000 : 150;
      await new Promise((res, rej) => { const t = setTimeout(res, wait); if (opts && opts.signal) opts.signal.addEventListener('abort', () => { clearTimeout(t); rej(new DOMException('aborted', 'AbortError')); }); });
      if (w.__nano.mode === 'throw') throw new Error('The model crashed (stand-in).');
      if (w.__nano.mode === 'junk') return 'Sure! Here is your worksheet: {not json';
      return JSON.stringify(answer(text));
    },
  };
  w.LanguageModel = {
    availability: async (o) => { w.__nano.options = o; w.__nano.checks = (w.__nano.checks || 0) + 1; if (w.__nano.availThrow) throw new Error('availability failed (stand-in)'); return w.__nano.availability; },
    create: async (o) => {
      w.__nano.creates++;
      if (w.__nano.createHang) await new Promise(r => { w.__nano.release = r; }); w.__nano.system = (o.initialPrompts && o.initialPrompts[0] && o.initialPrompts[0].content) || '';
      w.__nano.createOptions = { expectedInputs: o.expectedInputs, expectedOutputs: o.expectedOutputs };
      if (w.__nano.availability === 'downloadable') {
        const t = new EventTarget(); if (o.monitor) o.monitor(t);
        for (const loaded of [0.25, 0.6, 1]) { await new Promise(r => setTimeout(r, 250)); const e = new Event('downloadprogress'); e.loaded = loaded; t.dispatchEvent(e); }
        w.__nano.availability = 'available';
      }
      return session;
    },
  };
}

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || (require('fs').existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined), args: ['--no-sandbox'] });
  const anthropic = [];
  async function open(avail, { theme = 'light', keepStorage = null } = {}) {
    const ctx = await b.newContext({ viewport: { width: 1360, height: 900 }, colorScheme: theme });
    await ctx.addInitScript(standIn, avail);
    if (keepStorage) await ctx.addInitScript(s => { if (!sessionStorage.getItem('__seeded')) { for (const [k, v] of Object.entries(JSON.parse(s))) localStorage.setItem(k, v); sessionStorage.setItem('__seeded', '1'); } }, keepStorage);
    const p = await ctx.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/fonts\.g|Failed to load resource/.test(m.text())) errs.push(m.text()); });
    p.on('request', r => { if (/anthropic\.com/.test(r.url())) anthropic.push(r.url()); });
    await p.goto(PAGE); await p.waitForTimeout(500);
    return { p, ctx, errs };
  }
  const chooseNano = async p => { await p.click('#b-ai'); await p.waitForTimeout(150); await p.selectOption('#ai-engine', 'nano'); await p.waitForTimeout(250); };
  const say = async (p, t) => { await p.fill('.aip textarea', t); await p.press('.aip textarea', 'Enter'); };
  const idle = p => p.waitForFunction(() => !document.querySelector('.aip.busy'), null, { timeout: 15000 });
  const regions = p => p.evaluate(() => window.iCalPad.state.doc.regions.map(r => ({ id: r.id, type: r.type, src: r.src, ag: r.ag, al: r.al, x: r.x, y: r.y, err: (window.iCalPad.state.results.get(r.id) || {}).err })));
  const lastBot = p => p.evaluate(() => { const m = [...document.querySelectorAll('.am.bot')].pop(); return m && { text: m.querySelector('.tx').innerText, err: m.querySelector('.err').innerText, undo: !m.querySelector('[data-undo]').hidden, use: m.querySelector('.use').textContent, hint: !!m.querySelector('.bm-hint') && !m.querySelector('.bm-hint').hidden }; });
  const nano = p => p.evaluate(() => ({ ...window.__nano, schema: !!window.__nano.schema }));
  const srcOf = async (p, re) => (await regions(p)).filter(r => r.ag).map(r => r.src).filter(s => re.test(s));

  // ---------- a browser without Gemini Nano ----------
  {
    const { p, ctx, errs } = await open(null);
    await chooseNano(p);
    const card = await p.textContent('.aip-setup');
    ok(card.includes('This browser does not have Gemini Nano') && card.includes('desktop Chrome 148 or later') && card.includes('Choose Claude instead'), 'unsupported browser: says why and what is needed', card.slice(0, 400));
    ok(card.includes('about 4 GB') && card.includes('22 GB of free disk space') && card.includes('more than 4 GB of memory or 16 GB of RAM with 4 CPU cores') && card.includes('slower than Claude'), 'the card states size, disk, hardware and speed');
    ok(!(await p.$('.aip-setup button:has-text("Download")')), 'no download button where it cannot run');
    await p.click('#ai-nback'); await p.waitForTimeout(100);
    ok(await p.isVisible('.aip-ready .aip-nanocard'), 'the card stays above the chat while the model is not ready');
    await say(p, 'A beam, 6 m span'); await p.waitForTimeout(300);
    ok(!(await p.$('.am.user')) && (await p.inputValue('.aip textarea')) === 'A beam, 6 m span', 'sending while not ready keeps the message and sends nothing');
    ok(errs.length === 0, 'no page errors (unsupported)', errs);
    await ctx.close();
  }
  // ---------- a computer Chrome says cannot run it ----------
  {
    const { p, ctx } = await open('unavailable');
    await chooseNano(p);
    const card = await p.textContent('.aip-setup');
    ok(card.includes('Chrome says this computer cannot run Gemini Nano') && card.includes('22 GB of free disk space'), 'unavailable: says why and what is needed');
    ok((await nano(p)).creates === 0, 'checking availability creates no session');
    await ctx.close();
  }
  // ---------- download only on a click, with progress; the choice is remembered ----------
  let saved;
  {
    const { p, ctx, errs } = await open('downloadable');
    await chooseNano(p);
    ok((await nano(p)).creates === 0, 'choosing Gemini Nano downloads nothing');
    const opts = (await nano(p)).options;
    ok(opts && opts.expectedInputs.some(i => i.type === 'image') && opts.expectedOutputs[0].languages[0] === 'en', 'availability is asked with the session options', opts);
    ok(await p.isVisible('button:has-text("Download Gemini Nano (about 4 GB)")'), 'a Download button with the size');
    await p.click('button:has-text("Download Gemini Nano (about 4 GB)")');
    await p.waitForSelector('.aip-setup progress', { timeout: 3000 });
    const mid = await p.textContent('.aip-setup');
    ok(/Downloading Gemini Nano… \d+%/.test(mid), 'progress is shown while downloading', mid.slice(0, 300));
    await p.waitForSelector('.aip-setup .aip-ok', { timeout: 5000 });
    const n = await nano(p);
    ok(n.creates === 1 && /iCalPad/.test(n.system) && /Never calculate anything yourself/.test(n.system), 'one session, created by the click, with the instructions', n.creates);
    ok(n.createOptions.expectedInputs.length === 2, 'create() uses the same options as availability()');
    saved = await p.evaluate(() => JSON.stringify(localStorage));
    ok(JSON.parse(saved)['icalpad.ai.engine'] === 'nano', 'the choice is saved in this browser');
    ok(errs.length === 0, 'no page errors (download)', errs);
    await ctx.close();
  }
  {
    const { p, ctx } = await open('available', { keepStorage: saved });
    await p.click('#b-ai'); await p.waitForTimeout(250);
    ok(await p.isVisible('.aip textarea') && (await p.textContent('.aip-eng')).includes('Gemini Nano'), 'after a reload the panel opens on Gemini Nano, ready');
    await p.click('[data-a="settings"]'); await p.waitForTimeout(100);
    ok(await p.inputValue('#ai-engine') === 'nano', 'and Settings shows it chosen');
    await ctx.close();
  }

  // ---------- the basic mode: build, follow-ups, undo, edit values ----------
  {
    const { p, ctx, errs } = await open('available');
    await p.evaluate(() => localStorage.setItem('icalpad.ai.orKey', 'or-test'));
    await p.reload(); await p.waitForTimeout(400);
    ok(await p.evaluate(() => localStorage.getItem('icalpad.ai.orKey')) === null, 'OpenRouter leftovers are removed at start-up');
    await p.evaluate(() => { const S = window.iCalPad.state; S.doc.regions.slice().forEach(r => window.iCalPad.cmd.remove(r.id)); window.iCalPad.cmd.add({ type: 'math', src: 'a_0 := 1' }); });
    await chooseNano(p); await p.click('#ai-nback');
    ok(await p.isHidden('.aip-mode'), 'Neat up / Set up and solve are Claude options, hidden for Gemini Nano');
    ok((await p.textContent('.aip-in .aip-note')).includes('With Gemini Nano, everything stays on this computer'), 'the privacy note for Gemini Nano');
    await say(p, 'Simply supported beam: w = 12 kN/m, span L = 6 m, E = 200 GPa. Find M_max and the deflection, and check it against L/360.');
    await idle(p);
    let r = await regions(p), bot = await lastBot(p);
    const ag = r.filter(x => x.ag);
    ok(ag.length === 10 && ag.every(x => x.ag === ag[0].ag) && ag.some(x => x.src === 'w := 12 kN/m' && x.al === 'uniform load'), 'built at once: every line tagged with its group and label', ag.map(x => x.src));
    ok(ag[0].y > r.find(x => x.src === 'a_0 := 1').y, 'a new worksheet goes below what is on the page');
    ok(/M_max\s+54 kN·m/.test(bot.text) && /delta\s+12\.6562 mm/.test(bot.text) && /delta <= L\/360\s+OK/.test(bot.text), 'the results iCalPad computed, with enough digits', bot.text);
    ok(/I\s*second moment of area\s*8×10⁷ mm⁴\s*assumed/.test(bot.text) && /w\s*uniform load\s*12 kN\/m\s*read/.test(bot.text), 'the table marks what was read and what was assumed', bot.text);
    ok(bot.undo && bot.hint && /edit the values/.test(bot.text), 'Undo and "edit the values" are offered');
    let n = await nano(p);
    ok(n.asked.length === 1 && n.schema && n.clones === 1 && n.destroys === 1, 'one prompt, with the schema, on a copy of the session that is destroyed', n);

    // a follow-up: replaced in place, the unasked change undone by code, one undo step
    const firstY = ag[0].y, firstX = ag[0].x;
    await say(p, 'Make the span 8 m'); await idle(p);
    r = await regions(p); bot = await lastBot(p);
    let ag2 = r.filter(x => x.ag);
    ok(ag2.length === 10 && ag2[0].ag !== ag[0].ag && ag2[0].y === firstY && ag2[0].x === firstX, 'the follow-up replaces the worksheet in the same place', ag2.map(x => [x.src, x.y]));
    ok(ag2.some(x => x.src === 'L := 8 m') && ag2.some(x => x.src === 'w := 12 kN/m'), 'the asked value changed; the value the model changed unasked is back', ag2.map(x => x.src));
    ok(/L: 6 m → 8 m/.test(bot.text) && !/w: /.test(bot.text), 'the reply lists the change', bot.text);
    ok(/M_max\s+96 kN·m/.test(bot.text), 'and the new result from iCalPad (12·8²/8 = 96)', bot.text);
    ok(/assumed/.test(bot.text), 'a value assumed in the first reply stays marked assumed');
    // the page's own Undo takes the whole follow-up back in one step
    await p.click('#b-undo'); await p.waitForTimeout(200);
    r = await regions(p);
    ok(r.filter(x => x.ag).some(x => x.src === 'L := 6 m') && !r.some(x => x.src === 'L := 8 m') && r.filter(x => x.ag).length === 10, 'one page undo step brings back the previous worksheet');
    await p.click('#b-redo'); await p.waitForTimeout(200);

    // the model blanks a value: code keeps it
    await say(p, 'Make the load 20 kN/m'); await idle(p);
    r = await regions(p); bot = await lastBot(p);
    ok(r.some(x => x.src === 'w := 20 kN/m') && r.some(x => x.src === 'E := 200 GPa'), 'a value never becomes empty or zero by accident', r.filter(x => x.ag).map(x => x.src));
    // "remove" and "rename", read from the message by code
    await say(p, 'Remove the deflection check'); await idle(p);
    r = await regions(p);
    ok(!r.some(x => x.src === 'delta <= L/360') && r.some(x => /^delta := /.test(x.src)), 'remove: the check goes, the deflection stays');
    await say(p, 'Rename delta to delta_mid'); await idle(p);
    r = await regions(p); bot = await lastBot(p);
    ok(r.some(x => x.src === 'delta_mid := 5*w*L^4/(384*E*I)') && r.some(x => x.src === 'delta_mid = mm') && /Renamed delta to delta_mid/.test(bot.text), 'rename', bot.text);
    // a message with no change: the user's text is quoted as text
    await say(p, 'hmm **nice** <img src=x onerror="window.__pwned=1"> [link](https://example.com) $x^2$'); await idle(p);
    bot = await lastBot(p);
    ok(/I did not find a change to make in "hmm \*\*nice\*\* <img/.test(bot.text) && await p.evaluate(() => !window.__pwned && !document.querySelector('.am.bot img, .am.bot a, .am.bot strong')), 'quoting the user does not render their markdown or HTML', bot.text);

    // hand edit, then a follow-up
    await p.evaluate(() => { const rg = window.iCalPad.state.doc.regions.find(r => r.src === 'L := 8 m'); window.iCalPad.cmd.edit(rg.id, { src: 'L := 7 m' }); });
    await say(p, 'Make the load 15 kN/m'); await idle(p);
    r = await regions(p); bot = await lastBot(p);
    ok(r.some(x => x.src === 'L := 7 m') && r.some(x => x.src === 'w := 15 kN/m'), 'a hand edit on the page is read back before a follow-up', r.filter(x => x.ag).map(x => x.src));
    ok(/Your edits on the page were kept: L: 8 m → 7 m/.test(bot.text) && /your edit on the page/.test(bot.text), 'and the reply says so', bot.text);
    // a hand edit that cannot be read is replaced, and the reply says Undo brings it back
    await p.evaluate(() => { const rg = window.iCalPad.state.doc.regions.find(r => r.src === 'E := 200 GPa'); window.iCalPad.cmd.edit(rg.id, { src: 'E := 210 GPa +' }); });
    await say(p, 'Make the span 9 m'); await idle(p);
    r = await regions(p); bot = await lastBot(p);
    ok(r.some(x => x.src === 'E := 200 GPa') && /could not be read, so it was replaced\. Undo AI changes brings it back/.test(bot.text), 'an unreadable hand edit is replaced, and the reply says so', bot.text);

    // undo a middle reply: every later reply is undone too, and their Undo buttons go
    const before = await p.evaluate(() => document.querySelectorAll('.am.bot').length);
    // replies with Undo: build, span 8, load 20, remove, rename, (no change), load 15, span 9. Undo "rename" (the 5th reply).
    await p.evaluate(() => { document.querySelectorAll('.am.bot')[4].querySelector('[data-undo]').click(); });
    await p.waitForTimeout(250);
    r = await regions(p);
    const marks = await p.evaluate(() => [...document.querySelectorAll('.am.bot')].map(m => ({ undo: !m.querySelector('[data-undo]').hidden ? m.querySelector('[data-undo]').textContent : '', note: (m.querySelector('.ft .muted') || {}).textContent || '', hint: m.querySelector('.bm-hint') ? !m.querySelector('.bm-hint').hidden : null })));
    const want = ['## Simply supported beam', 'w := 20 kN/m', 'L := 8 m', 'E := 200 GPa', 'I := 8e7 mm^4', 'M_max := w*L^2/8', 'M_max = kN*m', 'delta := 5*w*L^4/(384*E*I)', 'delta = mm'];
    ok(JSON.stringify(r.filter(x => x.ag).map(x => x.src)) === JSON.stringify(want), 'undoing a middle reply goes back to the page before it, with no leftovers', r.filter(x => x.ag).map(x => x.src));
    ok(marks[4].undo === 'AI changes undone' && [6, 7].every(i => !marks[i].undo && marks[i].note === 'Changes undone.') && [0, 1, 2, 3].every(i => marks[i].undo === 'Undo AI changes'), 'later replies are marked undone and lose their Undo buttons; earlier ones keep theirs', marks);
    ok(marks.filter(m => m.hint).length === 1 && marks[3].hint, 'only the worksheet on the page offers "edit the values"', marks);
    // a change after undo works on the restored worksheet
    await say(p, 'Make the span 5 m'); await idle(p);
    r = await regions(p); bot = await lastBot(p);
    ok(r.some(x => x.src === 'L := 5 m') && r.some(x => x.src === 'w := 99 kN/m') === false && r.some(x => x.src === 'w := 20 kN/m'), 'a follow-up after undo starts from the restored worksheet', r.filter(x => x.ag).map(x => x.src));

    // edit the values, Rebuild
    await p.click('.am.bot:last-child .bm-edit'); await p.waitForTimeout(100);
    ok(await p.isVisible('.bm-ed'), 'edit the values opens a form');
    await p.fill('.bm-ed input[aria-label="Unit of w"]', 'furlong'); await p.click('.bm-ed button:has-text("Rebuild")'); await p.waitForTimeout(100);
    ok((await p.textContent('.bm-ed .aip-warn')).includes('does not know the unit "furlong"'), 'an unknown unit is caught before rebuilding');
    await p.fill('.bm-ed input[aria-label="Unit of w"]', 'kN/m'); await p.fill('.bm-ed input[aria-label="Value of w"]', '25');
    await p.click('.bm-ed button:has-text("Rebuild")'); await p.waitForTimeout(250);
    r = await regions(p); bot = await lastBot(p);
    ok(r.some(x => x.src === 'w := 25 kN/m') && /Rebuilt with your values/.test(bot.text) && /w: 20 kN\/m → 25 kN\/m/.test(bot.text) && /you typed it/.test(bot.text) && bot.undo, 'Rebuild: a new reply with the change and its own Undo', bot.text);
    // an open editor closes when a later change makes it stale
    await p.click('.am.bot:last-child .bm-edit'); await p.waitForTimeout(100);
    await say(p, 'Make the span 4 m'); await idle(p);
    ok(!(await p.$('.bm-ed')), 'an open value editor closes when a later change makes it stale');

    // out of scope: no model call
    const asked = (await nano(p)).asked.length;
    await say(p, 'Plot the deflection along the beam'); await idle(p);
    bot = await lastBot(p);
    ok(/outside what the basic mode can do/.test(bot.text) && /Choose Claude/.test(bot.text) && (await nano(p)).asked.length === asked, 'out of scope: a plain message, and the model is not asked', bot.text);
    // a new request is built alongside
    const groups = new Set((await regions(p)).map(x => x.ag).filter(Boolean)).size;
    await say(p, 'Make a worksheet for the area of a circle with r = 5 cm'); await idle(p);
    r = await regions(p); bot = await lastBot(p);
    ok(new Set(r.map(x => x.ag).filter(Boolean)).size === groups + 1 && r.some(x => x.src === 'L := 4 m') && r.some(x => x.src === 'r := 5 cm'), 'a new request is built next to the old one', r.filter(x => x.ag).map(x => x.src));
    ok(/A\s+78\.5398 cm²|A\s+78\.5398 cm\^2/.test(bot.text), 'circle area from iCalPad', bot.text);
    ok(/r\s*radius\s*5 cm\s*read/.test(bot.text), 'read from the message');

    // the model fails: an error, invalid JSON
    await p.evaluate(() => { window.__nano.mode = 'throw'; });
    await say(p, 'Make the radius 6 cm'); await idle(p);
    bot = await lastBot(p);
    ok(/Gemini Nano could not answer: The model crashed/.test(bot.err) && /Try again/.test(bot.err), 'a model error is shown, with Try again', bot);
    await p.evaluate(() => { window.__nano.mode = 'junk'; });
    await p.click('.am.bot:last-child .err button:has-text("Try again")'); await idle(p);
    bot = await lastBot(p);
    ok(/did not return a worksheet/.test(bot.err), 'invalid JSON is reported, nothing is built', bot);
    ok((await regions(p)).some(x => x.src === 'r := 5 cm'), 'and the worksheet is unchanged');
    await p.evaluate(() => { window.__nano.mode = 'ok'; });
    await p.click('.am.bot:last-child .err button:has-text("Try again")'); await idle(p);
    ok((await regions(p)).some(x => x.src === 'r := 6 cm'), 'Try again works once the model answers');

    // Stop: a double click on Send does not stop; Stop does
    await p.evaluate(() => { window.__nano.mode = 'slow'; });
    await p.fill('.aip textarea', 'Make the radius 7 cm');
    await p.dblclick('.aip [data-a="send"]'); await p.waitForTimeout(200);
    ok(await p.isVisible('.aip.busy'), 'a double click on Send does not land on Stop');
    await p.waitForTimeout(400); await p.click('.aip [data-a="stop"]'); await idle(p);
    bot = await lastBot(p);
    ok(/Stopped\./.test(bot.text) && (await regions(p)).some(x => x.src === 'r := 6 cm'), 'Stop stops, and nothing changes', bot);
    await p.evaluate(() => { window.__nano.mode = 'ok'; });
    // a very long message is refused before the model is asked
    await p.fill('.aip textarea', 'x '.repeat(2600)); await p.press('.aip textarea', 'Enter'); await p.waitForTimeout(200);
    ok((await p.textContent('.toast')).includes('Gemini Nano takes up to 4,000'), 'a very long message is refused with a reason');
    await p.fill('.aip textarea', '');
    // a picture is sent as an image
    await p.setInputFiles('.aip input[type=file]', { name: 'hand.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64') });
    await p.waitForTimeout(200);
    const imgsBefore = (await nano(p)).images;
    await say(p, ''); await p.press('.aip textarea', 'Enter'); await idle(p);
    bot = await lastBot(p);
    ok((await nano(p)).images === imgsBefore + 1 && /read from the picture/.test(bot.text) && /R\s+38\.3157 m/.test(bot.text), 'a picture is a new request, read as an image', bot.text);
    await p.setInputFiles('.aip input[type=file]', { name: 'page.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n1 0 obj<</Type /Page>>endobj\n%%EOF') });
    await p.waitForTimeout(200);
    ok((await p.textContent('.toast')).includes('Gemini Nano reads pictures, not PDF files') && !(await p.$('.aip-chip')), 'a PDF is refused for Gemini Nano with a reason');


    // reload, then a follow-up on what is on the page
    await p.reload(); await p.waitForTimeout(500);
    await p.click('#b-ai'); await p.waitForTimeout(200);
    await say(p, 'Make the launch speed 25 m/s'); await idle(p);
    r = await regions(p); bot = await lastBot(p);
    ok(r.some(x => x.src === 'v0 := 25 m/s') && /v0: 20 m\/s → 25 m\/s/.test(bot.text), 'after a reload a follow-up changes the newest worksheet on the page', r.filter(x => x.ag).map(x => x.ag.slice(0,9) + ' ' + x.src));
    // New chat, then a follow-up
    await p.click('[data-a="new"]'); await p.waitForTimeout(100);
    await say(p, 'Make the angle 40 deg'); await idle(p);
    r = await regions(p);
    ok(r.some(x => x.src === 'theta := 40 deg'), 'after New chat a follow-up still finds the worksheet on the page');
    // switching models starts a new chat
    await p.click('[data-a="settings"]'); await p.selectOption('#ai-engine', 'claude'); await p.waitForTimeout(150);
    ok(!(await p.$('.am')) && (await p.textContent('.toast')).includes('new chat'), 'switching the AI model starts a new chat');
    ok(errs.length === 0, 'no page errors (basic mode)', errs);
    // screenshots of a reply, light and dark
    await p.selectOption('#ai-engine', 'nano'); await p.click('#ai-nback');
    await p.evaluate(() => { const S = window.iCalPad.state; S.doc.regions.slice().forEach(r => window.iCalPad.cmd.remove(r.id)); });
    await say(p, 'Simply supported beam: w = 12 kN/m, span L = 6 m, E = 200 GPa. Find M_max and the deflection, and check it against L/360.'); await idle(p);
    await say(p, 'Make the span 8 m'); await idle(p);
    await p.screenshot({ path: '/tmp/nano-light.png' });
    await p.emulateMedia({ colorScheme: 'dark' }); await p.waitForTimeout(200);
    await p.screenshot({ path: '/tmp/nano-dark.png' });
    await ctx.close();
  }
  // ---------- problems found by the independent tester, each fixed and checked here ----------
  {
    const { p, ctx, errs } = await open('available');
    await chooseNano(p); await p.click('#ai-nback');
    // the start page defines m := 1200 kg, which hides the unit m in the lines below it
    ok(await p.evaluate(() => window.iCalPad.state.doc.regions.some(r => r.src === 'm := 1200 kg')), 'the start page has m := 1200 kg');
    await say(p, 'Simply supported beam: w = 12 kN/m, span L = 6 m, E = 200 GPa. Find M_max and the deflection, and check it against L/360.'); await idle(p);
    let bot = await lastBot(p), r = await regions(p);
    ok(r.some(x => x.ag && x.src === 'L := 6000 mm') && !r.some(x => x.ag && x.err) && /M_max\s+54000 kN·mm/.test(bot.text) && /delta\s+12\.656[23] mm/.test(bot.text) && /m is a variable on this page/.test(bot.text), 'on the start page (m := 1200 kg) the results are right, in mm, and the reply says why', [bot.text.slice(0, 900), r.filter(x => x.ag && x.err)]);
    // the user's own lines are never hidden under the assistant's lines after a follow-up
    await p.evaluate(() => { const C = window.iCalPad.cmd, g = window.iCalPad.state.doc.regions.filter(r => r.ag); const L = g.find(r => /^L := /.test(r.src)); C.add({ type: 'math', src: 'my_own := 42' }, L.id); C.add({ type: 'math', src: 'below_1 := 7' }, g[g.length - 1].id); });
    await say(p, 'Also show the end shear V = wL/2'); await idle(p);
    const boxes = await p.evaluate(() => [...document.querySelectorAll('#rgs > *')].map(e => { const b = e.getBoundingClientRect(); return { t: b.top, b: b.bottom, l: b.left, r: b.right, txt: e.textContent.slice(0, 20) }; }).filter(b => b.b > b.t));
    const overlap = []; for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) { const a = boxes[i], c = boxes[j]; if (a.l < c.r && c.l < a.r && a.t < c.b - 2 && c.t < a.b - 2) overlap.push([a.txt, c.txt]); }
    ok(overlap.length === 0, 'after a follow-up no block lies on top of another (your own lines are moved below)', overlap);
    ok((await regions(p)).some(x => x.src === 'my_own := 42') && (await regions(p)).some(x => x.src === 'below_1 := 7'), 'and your own lines are still there');
    // the page's Redo is not offered with a stale state right after a reply
    ok(await p.isDisabled('#b-redo'), 'Redo is off right after a reply (the reply is already one undo step)');
    // page Undo takes the reply back; "Undo AI changes" then does not bring lines back
    await p.click('#b-undo'); await p.waitForTimeout(150); await p.click('#b-undo'); await p.waitForTimeout(150);
    const afterPageUndo = (await regions(p)).filter(x => x.ag).length;
    await p.evaluate(() => [...document.querySelectorAll('.am.bot [data-undo]')].filter(b => !b.hidden && !b.disabled).pop().click()); await p.waitForTimeout(200);
    ok((await regions(p)).filter(x => x.ag).length === afterPageUndo, '"Undo AI changes" after the page\'s own Undo adds nothing back', [afterPageUndo, (await regions(p)).filter(x => x.ag).length]);
    await p.click('#b-redo'); await p.waitForTimeout(150); await p.click('#b-redo'); await p.waitForTimeout(150);
    // undo after a hand edit says the edit is undone too
    await p.click('[data-a="new"]');
    await p.evaluate(() => { const S = window.iCalPad.state; S.doc.regions.slice().forEach(r => window.iCalPad.cmd.remove(r.id)); });
    await say(p, 'Make a worksheet for the area of a circle with r = 5 cm'); await idle(p);
    await p.evaluate(() => { const rg = window.iCalPad.state.doc.regions.find(r => r.src === 'r := 5 cm'); window.iCalPad.cmd.edit(rg.id, { src: 'r := 7 cm' }); });
    await p.click('.am.bot:last-child [data-undo]'); await p.waitForTimeout(150);
    ok((await p.textContent('.toast')).includes('the edit you made to those lines afterwards. Ctrl+Z brings it back'), 'undoing a reply after editing its lines says so');
    // edit the values: a unit of another kind is refused
    await say(p, 'Make a worksheet for the area of a circle with r = 5 cm'); await idle(p);
    await p.click('.am.bot:last-child .bm-edit'); await p.fill('.bm-ed input[aria-label="Unit of r"]', 'kg'); await p.click('.bm-ed button:has-text("Rebuild")'); await p.waitForTimeout(100);
    ok((await p.textContent('.bm-ed .aip-warn')).includes('kg is not the same kind of unit as cm'), 'edit the values: a unit of another kind is refused');
    await p.click('.bm-ed button:has-text("Cancel")');
    // a PDF waiting in Claude mode is removed when switching to Gemini Nano
    await p.click('[data-a="settings"]'); await p.selectOption('#ai-engine', 'claude'); await p.waitForTimeout(100);
    await p.setInputFiles('.aip input[type=file]', { name: 'page.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n1 0 obj<</Type /Page>>endobj\n%%EOF') });
    await p.waitForTimeout(150);
    ok(await p.$('.aip-chip'), 'a PDF can wait to be sent to Claude');
    ok(await p.isVisible('#ai-engine'), 'Claude without a key keeps the settings open');
    await p.selectOption('#ai-engine', 'nano'); await p.waitForTimeout(150);
    ok(!(await p.$('.aip-chip')) && (await p.textContent('.toast')).includes('PDF waiting to be sent was removed'), 'switching to Gemini Nano removes it, and says so');
    ok(errs.length === 0, 'no page errors (fixes)', errs);
    await ctx.close();
  }
  {
    // reload, then a hand edit that cannot be read: the line stays as written
    const { p, ctx } = await open('available');
    await chooseNano(p); await p.click('#ai-nback');
    await p.evaluate(() => { const S = window.iCalPad.state; S.doc.regions.slice().forEach(r => window.iCalPad.cmd.remove(r.id)); });
    await say(p, 'Simply supported beam: w = 12 kN/m, span L = 6 m, E = 200 GPa. Find M_max and the deflection, and check it against L/360.'); await idle(p);
    await p.reload(); await p.waitForTimeout(500); await p.click('#b-ai'); await p.waitForTimeout(150);
    await p.evaluate(() => { const rg = window.iCalPad.state.doc.regions.find(r => r.src === 'E := 200 GPa'); window.iCalPad.cmd.edit(rg.id, { src: 'E := 210 GPa +* (' }); });
    await say(p, 'set w to 30 kN/m'); await idle(p);
    const r = await regions(p), bot = await lastBot(p);
    ok(r.some(x => x.src === 'E := 210 GPa +* (') && /left on the page as you wrote it/.test(bot.text) && r.some(x => x.src === 'w := 30 kN/m'), 'after a reload, a hand edit that cannot be read stays as written, and the reply says so', [bot.text.slice(0, 400), r.map(x => x.src)]);
    await ctx.close();
  }
  {
    // second round: compact layout, kept line in its place, undo with nothing on the page, no polling for Claude
    const { p, ctx, errs } = await open('available');
    await chooseNano(p); await p.click('#ai-nback');
    await p.evaluate(() => { const S = window.iCalPad.state; S.doc.regions.slice().forEach(r => window.iCalPad.cmd.remove(r.id)); });
    await say(p, 'Simply supported beam: w = 12 kN/m, span L = 6 m, E = 200 GPa. Find M_max and the deflection, and check it against L/360.'); await idle(p);
    await p.evaluate(() => { const C = window.iCalPad.cmd, g = window.iCalPad.state.doc.regions.filter(r => r.ag); for (const [k, src] of [[1, 'own_a := 1'], [4, 'own_b := 2'], [7, 'own_c := 3']]) C.add({ type: 'math', src }, g[k].id); });
    await say(p, 'Also show the end shear V = wL/2'); await idle(p);
    const ys = await p.evaluate(() => { const R = window.iCalPad.state.doc.regions, el = id => document.querySelector(`[data-id="${id}"]`); return ['own_a := 1', 'own_b := 2', 'own_c := 3'].map(s => R.find(r => r.src === s)).map(r => r.y); });
    ok(ys[0] < ys[1] && ys[1] < ys[2] && ys[2] - ys[0] < 160, 'your own lines moved below the worksheet stay in order, without big gaps', ys);
    // a line that cannot be read, after a reload, stays in its place among the new lines and joins the worksheet
    await p.reload(); await p.waitForTimeout(500); await p.click('#b-ai'); await p.waitForTimeout(150);
    await p.evaluate(() => { const rg = window.iCalPad.state.doc.regions.find(r => r.src === 'E := 200 GPa'); window.iCalPad.cmd.edit(rg.id, { src: 'E := 210 GPa +* (' }); });
    await say(p, 'set w to 30 kN/m'); await idle(p);
    let order = await p.evaluate(() => window.iCalPad.state.doc.regions.filter(r => r.ag).map(r => r.src));
    ok(order.indexOf('E := 210 GPa +* (') > order.indexOf('L := 6 m') && order.indexOf('E := 210 GPa +* (') < order.findIndex(x => /^delta :=/.test(x)), 'the kept line stays in its place, above the lines that use it', order);
    await p.evaluate(() => { const rg = window.iCalPad.state.doc.regions.find(r => r.src === 'E := 210 GPa +* ('); window.iCalPad.cmd.edit(rg.id, { src: 'E := 210 GPa' }); });
    await say(p, 'set w to 20 kN/m'); await idle(p);
    const ask = (await nano(p)).asked.slice(-1)[0];
    ok(/"name":"E","value":210/.test(ask) && (await regions(p)).filter(x => x.ag && x.err).length === 0, 'once fixed, it is part of the worksheet again: the model sees it and nothing fails', ask.slice(0, 300));
    // "Undo AI changes" when the page's own Undo already took the changes back
    await say(p, 'Make the span 8 m'); await idle(p);
    await p.evaluate(() => document.querySelector('.am.bot:last-child [data-undo]').click()); await p.waitForTimeout(150);
    await p.click('#b-undo'); await p.waitForTimeout(200);
    const before = (await regions(p)).filter(x => x.ag).map(x => x.src).join('|');
    await p.evaluate(() => { const u = [...document.querySelectorAll('.am.bot [data-undo]')].filter(b => !b.hidden && !b.disabled); u[u.length - 1].click(); }); await p.waitForTimeout(150);
    ok((await regions(p)).filter(x => x.ag).map(x => x.src).join('|') === before || (await p.textContent('.toast')).includes('nothing to undo'), 'when there is nothing left to undo, the reply says so instead of claiming it undid something');
    // choosing Claude stops asking Chrome about a download
    await p.evaluate(() => { window.__nano.availability = 'downloading'; });
    await p.click('[data-a="settings"]'); await p.waitForTimeout(300);
    await p.selectOption('#ai-engine', 'claude'); const c0 = (await nano(p)).checks; await p.waitForTimeout(11000);
    ok((await nano(p)).checks === c0, 'with Claude chosen, Chrome is not asked about the download again', [c0, (await nano(p)).checks]);
    ok(errs.length === 0, 'no page errors (second round)', errs);
    await ctx.close();
  }
  {
    // availability() fails: Try again asks again, and never starts the download
    const { p, ctx } = await open('downloadable');
    await p.evaluate(() => { window.__nano.availThrow = true; });
    await chooseNano(p);
    ok((await p.textContent('.aip-setup')).includes('Chrome could not say whether Gemini Nano can run here'), 'a failed check says so');
    await p.evaluate(() => { window.__nano.availThrow = false; });
    await p.click('.aip-setup button:has-text("Try again")'); await p.waitForTimeout(300);
    ok((await nano(p)).creates === 0 && await p.isVisible('button:has-text("Download Gemini Nano (about 4 GB)")'), 'Try again after a failed check asks again and offers the Download button; nothing is downloaded');
    ok(!(await p.textContent('.aip-setup')).includes('The last attempt failed'), 'and the old error is not shown above the Download button');
    await ctx.close();
  }
  {
    // a download Chrome started elsewhere: no made-up percentage, and the card updates when it is done
    const { p, ctx } = await open('downloading');
    await chooseNano(p); await p.click('#ai-nback');
    ok((await p.textContent('.aip-ready')).includes('Chrome is downloading Gemini Nano…') && !/\d+%/.test(await p.textContent('.aip-ready')), 'a download started elsewhere shows no made-up percentage');
    await p.evaluate(() => { window.__nano.availability = 'available'; });
    await p.fill('.aip textarea', 'Make a worksheet for the area of a circle with r = 5 cm'); await p.press('.aip textarea', 'Enter'); await idle(p);
    ok((await regions(p)).some(x => x.src === 'r := 5 cm'), 'when Chrome has finished, the first Send works (it asks Chrome again)');
    await ctx.close();
  }
  {
    // Chrome never starts the model: Stop ends the wait, and the next request tries again
    const { p, ctx } = await open('available');
    await p.evaluate(() => { window.__nano.createHang = true; });
    await chooseNano(p); await p.click('#ai-nback');
    await p.fill('.aip textarea', 'Make a worksheet for the area of a circle with r = 5 cm'); await p.press('.aip textarea', 'Enter');
    await p.waitForTimeout(800); await p.click('.aip [data-a="stop"]'); await idle(p);
    await p.evaluate(() => { window.__nano.createHang = false; });
    await say(p, 'Make a worksheet for the area of a circle with r = 5 cm'); await idle(p);
    ok((await regions(p)).some(x => x.src === 'r := 5 cm') && (await nano(p)).creates === 2, 'after Stop on a start that hangs, the next request starts the model again', (await nano(p)).creates);
    await ctx.close();
  }
  ok(anthropic.length === 0, 'nothing was sent to Anthropic with Gemini Nano', anthropic);
  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
