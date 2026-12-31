// Browser tests for the chat reply formatter (src/72-chat-format.js + src/chat-format.css): node test/e2e/chat-format.e2e.js
// Needs Playwright and Chrome or Chromium. Set CHROME=/path/to/chrome to pick a browser.
// No network: KaTeX's pinned jsDelivr URLs are answered from the local npm copy, so loadKatex() itself runs,
// with its integrity checks. Screenshots go to /tmp/chat-format-light.png and /tmp/chat-format-dark.png.
const path = require('path'), fs = require('fs');
let chromium;
for (const m of ['playwright', '/opt/npm-tools/node_modules/playwright']) { try { ({ chromium } = require(m)); break; } catch (e) { /* try the next */ } }
if (!chromium) { console.log('Playwright is not installed; skipping the browser tests.'); process.exit(0); }
let KDIR = null;
for (const c of [() => path.dirname(require.resolve('katex/package.json')), () => '/opt/npm-tools/node_modules/katex']) { try { const d = c(); if (fs.existsSync(path.join(d, 'dist', 'katex.min.js'))) { KDIR = d; break; } } catch (e) { /* try the next */ } }
if (!KDIR) { console.log('KaTeX (npm package katex@0.16.47) is not installed; skipping the browser tests.'); process.exit(0); }
const JS = fs.readFileSync(path.resolve(__dirname, '../../src/72-chat-format.js'), 'utf8');
const CSS = fs.readFileSync(path.resolve(__dirname, '../../src/chat-format.css'), 'utf8');
const SHOTS = { light: '/tmp/chat-format-light.png', dark: '/tmp/chat-format-dark.png', source: '/tmp/chat-format-source.png' };
let pass = 0, fail = 0;
const ok = (c, label, extra) => { if (c) { pass++; console.log('PASS ' + label); } else { fail++; console.log('FAIL ' + label + (extra !== undefined ? '\n   ' + JSON.stringify(extra).slice(0, 600) : '')); } };
setTimeout(() => { console.log(`\nGave up after 3 minutes (${pass} passed, ${fail} failed so far)`); process.exit(1); }, 180000).unref();

// The app's theme (src/style.css) and the chat bubble rules it already has, so the module is seen as it will be in the app.
const THEME = `
:root { --paper:#FBFCF8; --chrome:#F3F6F0; --ink:#17262B; --ink2:#50615D; --ink3:#84938E; --rule:#BFD0C4; --rule2:#DDE7DF; --pen:#1C3FB8; --pen-soft:#E6EBFB; --ng:#BE3028;
  --ui: Barlow, system-ui, sans-serif; --math: "STIX Two Text", serif; --cond: "Barlow Semi Condensed", Barlow, system-ui, sans-serif; --desk:#E4EAE2; color-scheme: light; }
:root[data-theme="dark"] { --paper:#182124; --chrome:#141C1F; --ink:#E3ECE7; --ink2:#A7B6B1; --ink3:#71807C; --rule:#33454A; --rule2:#243235; --pen:#A3B9FF; --pen-soft:#1D2947; --ng:#FF857D; --desk:#0E1416; color-scheme: dark; }
* { box-sizing: border-box; }
html, body { margin: 0; }
body { background: var(--desk); color: var(--ink); font: 15px/1.45 var(--ui); padding: 12px; }
.aip { width: 384px; background: var(--chrome); border: 1px solid var(--rule); }
.aip-log { overflow: auto; padding: 10px 12px 14px; display: flex; flex-direction: column; gap: 12px; }
.am { font-size: 14.5px; line-height: 1.45; overflow-wrap: anywhere; }
.am.user { align-self: flex-end; max-width: 88%; background: var(--paper); border: 1px solid var(--rule); border-radius: 10px 10px 2px 10px; padding: 7px 11px; white-space: pre-wrap; }
.am.bot { border-left: 2px solid var(--pen); padding: 1px 0 1px 11px; }
.am.bot .tx p { margin: 0 0 7px; }
.am.bot .tx ul { margin: 0 0 7px; padding-left: 18px; }
.am.bot .tx h1, .am.bot .tx h2, .am.bot .tx h3 { font: 600 15px/1.3 var(--cond); margin: 8px 0 4px; }
.am.bot .tx code { font-size: 13px; background: var(--rule2); padding: 0 4px; border-radius: 3px; }
`;
const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>chat format</title></head><body>
<div class="aip"><div class="aip-log"><div class="am user">Check a 6 m beam under 20 kN/m and show a table.</div><div class="am bot"><div class="tx" id="reply"></div></div></div></div></body></html>`;

const REPLY = [
  'Here is the **beam check** for a 6 m simply supported span with $w = 20\\ \\text{kN/m}$ (*assumed* load).',
  '',
  '| Quantity | Value | Unit | Formula |',
  '|:---|---:|:---:|:---|',
  '| Largest moment | 90.0 | kN·m | $M = \\frac{wL^2}{8}$ |',
  '| Largest shear | 60.0 | kN | $V = \\frac{wL}{2}$ |',
  '| Section | `W310x39` | — | \\(S_x = 547\\ \\text{cm}^3\\) |',
  '| Pipe in a cell | a \\| b | | |',
  '',
  'The largest deflection is',
  '',
  '$$',
  '\\delta_{\\max} = \\frac{5\\,w L^4}{384\\,E I}',
  '$$',
  '',
  'with \\[ \\sigma = \\frac{M}{S} \\le f_y \\] at midspan, and the resultant is $\\sqrt{R_x^2 + R_y^2}$. Prices like $5 and $10 stay text, and so does \\$x\\$.',
  '',
  '\\begin{align*}',
  'R_A &= \\frac{wL}{2} \\\\',
  '    &= 60\\ \\text{kN}',
  '\\end{align*}',
  '',
  '### Steps',
  '1. Find the reactions.',
  '2. Check the moment:',
  '   - dead load',
  '   - live load',
  '3. Check the deflection.',
  '',
  'All members:',
  '',
  '| Member | Start | End | Length [m] | Axial [kN] | Shear [kN] | Moment [kN·m] | Utilization | Status |',
  '|---|---|---|--:|--:|--:|--:|--:|:-:|',
  '| B1 | N1 | N2 | 6.000 | 0.00 | 60.00 | 90.00 | 0.42 | OK |',
  '| B2 | N2 | N3 | 6.000 | 0.00 | 60.00 | 90.00 | 0.42 | OK |',
  '| C1 | N1 | N4 | 3.500 | -120.00 | 4.10 | 7.20 | 0.31 | OK |',
  '',
  '```js',
  'const M = w * L ** 2 / 8;  // $x$ and **not bold**',
  '```',
  '',
  '> Values are from the built-in solver.',
  '',
  'Injection attempts, all shown as text:',
  '<img src=x onerror="window.__pwned=1">',
  '<script>window.__pwned=1</script>',
  '[link](javascript:window.__pwned=1)',
  '<a href=javascript:window.__pwned=1>click</a>',
  '<iframe src="javascript:window.__pwned=1"></iframe>',
  '<svg onload="window.__pwned=1"><circle r="5"></circle></svg>',
  'https://example.com/plain-url',
  '',
  'TeX that would link or load files: $\\href{javascript:window.__pwned=1}{x}$, $\\url{javascript:window.__pwned=1}$, $\\includegraphics{x.png}$, $\\htmlClass{evil}{y}$.',
  '',
  '| Cell attempt | Value |',
  '|---|---|',
  '| <img src=x onerror="window.__pwned=1"> | <script>window.__pwned=1</script> |',
].join('\n');
const FORMULAS = 12;   // w, M, V, S_x, delta, sigma, sqrt, align*, \href, \url, \includegraphics, \htmlClass
const ATTEMPTS = ['<img src=x onerror="window.__pwned=1">', '<script>window.__pwned=1</script>', '[link](javascript:window.__pwned=1)', '<a href=javascript:window.__pwned=1>click</a>',
  '<iframe src="javascript:window.__pwned=1"></iframe>', '<svg onload="window.__pwned=1"><circle r="5"></circle></svg>', 'https://example.com/plain-url'];

// jsDelivr, answered from the local KaTeX files. Per page: how the script and stylesheet answer (ok, hold, abort, tamper).
const TYPES = { '.js': 'application/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf' };
const PREFIX = 'https://cdn.jsdelivr.net/npm/katex@0.16.47/';
async function open(b, cdn) {
  const ctx = await b.newContext({ viewport: { width: 440, height: 2600 }, deviceScaleFactor: 1 }), page = await ctx.newPage();
  const st = { js: 'ok', css: 'ok', hits: [], other: [], errors: [], release: null, ...cdn };
  st.held = new Promise(r => { st.release = r; });
  page.on('pageerror', e => st.errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') st.errors.push('console: ' + m.text()); });
  await ctx.route('**/*', async route => {
    const url = route.request().url();
    if (!url.startsWith(PREFIX)) { st.other.push(url); return route.abort(); }
    const rel = url.slice(PREFIX.length).split(/[?#]/)[0];
    if (!/^dist\/[\w./-]+$/.test(rel) || rel.includes('..') || !fs.existsSync(path.join(KDIR, rel))) return route.fulfill({ status: 404, body: 'not found' });
    st.hits.push(rel);
    const mode = rel === 'dist/katex.min.js' ? st.js : rel === 'dist/katex.min.css' ? st.css : 'ok';
    if (mode === 'abort') return route.abort('internetdisconnected');
    if (mode === 'hold') await st.held;
    let body = fs.readFileSync(path.join(KDIR, rel));
    if (mode === 'tamper') body = Buffer.concat([body, Buffer.from('\n;window.__tampered = 1;\n')]);
    return route.fulfill({ status: 200, headers: { 'content-type': TYPES[path.extname(rel)] || 'application/octet-stream', 'access-control-allow-origin': '*' }, body });
  });
  await page.setContent(PAGE);
  await page.addStyleTag({ content: THEME });
  await page.addStyleTag({ content: CSS });
  await page.addScriptTag({ content: JS });
  return { page, ctx, st };
}
const show = (page, text) => page.evaluate(t => { ChatFormat.render(t, document.getElementById('reply')); }, text);
const count = (page, sel) => page.$$eval(sel, e => e.length);

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || (fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined), args: ['--no-sandbox'] });

  // ---------- the main reply: source first, then KaTeX loads once ----------
  {
    const { page, ctx, st } = await open(b, { js: 'hold' });
    ok(await page.evaluate(() => typeof ChatFormat === "object" && !document.querySelector('script[src], link[rel="stylesheet"]')), 'the module loads and fetches nothing by itself');
    await show(page, REPLY);
    ok(await count(page, '#reply.cf') === 1, 'render() adds class cf to the container');
    ok(await count(page, '#reply .cf-math-src') === FORMULAS && await count(page, '#reply .katex') === 0, 'before KaTeX arrives every formula shows as its TeX source', { src: await count(page, '#reply .cf-math-src') });
    ok((await page.textContent('#reply .cf-table td .cf-math-src')) === 'M = \\frac{wL^2}{8}', 'the source text is the TeX itself');
    const tags = await page.evaluate(() => ({
      links: [...document.querySelectorAll('link[rel="stylesheet"]')].map(l => ({ href: l.href, integrity: l.integrity, co: l.crossOrigin, attrCo: l.getAttribute('crossorigin') })),
      scripts: [...document.querySelectorAll('script[src]')].map(s => ({ src: s.src, integrity: s.integrity, co: s.crossOrigin, attrCo: s.getAttribute('crossorigin') })),
      K: ChatFormat.KATEX,
    }));
    ok(tags.links.length === 1 && tags.links[0].href === tags.K.css && tags.links[0].integrity === tags.K.cssIntegrity && tags.links[0].attrCo === 'anonymous', 'one KaTeX stylesheet link, with integrity and crossorigin=anonymous', tags.links);
    ok(tags.scripts.length === 1 && tags.scripts[0].src === tags.K.js && tags.scripts[0].integrity === tags.K.jsIntegrity && tags.scripts[0].attrCo === 'anonymous', 'one KaTeX script, with integrity and crossorigin=anonymous', tags.scripts);
    ok(/^sha384-[A-Za-z0-9+/]{64}$/.test(tags.K.jsIntegrity) && /^sha384-[A-Za-z0-9+/]{64}$/.test(tags.K.cssIntegrity), 'integrity values are sha384');
    for (let k = 1; k <= 20; k++) await show(page, REPLY.slice(0, Math.round(REPLY.length * k / 20)));   // streaming: drawn again and again
    ok(await count(page, 'script[src]') === 1 && await count(page, 'link[rel="stylesheet"]') === 1, 'drawing the reply again (streaming) does not load KaTeX again');
    await page.locator('.aip').screenshot({ path: SHOTS.source });
    st.release();
    await page.waitForFunction(n => document.querySelectorAll('#reply .cf-math').length === n, FORMULAS, { timeout: 15000 }).catch(() => {});
    ok(await count(page, '#reply .cf-math') === FORMULAS && await count(page, '#reply .cf-math-src') === 0, 'once KaTeX loads, every waiting formula is drawn', { drawn: await count(page, '#reply .cf-math'), src: await count(page, '#reply .cf-math-src') });
    ok(await count(page, '#reply .cf-math > .katex, #reply .cf-math > .katex-display') === FORMULAS, '.katex elements exist for all formulas');
    ok(await count(page, '#reply .cf-display .katex-display') === 2 && await count(page, '#reply .cf-dmath .katex-display') === 1, 'display formulas: $$ block, align* block, and \\[…\\] inside a line');
    ok(st.hits.filter(h => h === 'dist/katex.min.js').length === 1 && st.hits.filter(h => h === 'dist/katex.min.css').length === 1, 'KaTeX script and stylesheet fetched once each', st.hits);
    ok(st.hits.some(h => /fonts\/KaTeX_.*\.woff2$/.test(h)), 'KaTeX fonts come from the same pinned place', st.hits.filter(h => h.includes('fonts')));
    ok(await page.evaluate(() => ChatFormat.loadKatex().then(k => k === window.katex)), 'loadKatex() resolves with KaTeX after loading');

    // table
    const t = page.locator('#reply .cf-table table').first();
    ok(await count(page, '#reply .cf-table') === 3, 'three tables, each in a scroll wrapper');
    ok(JSON.stringify(await t.locator('th').allTextContents()) === JSON.stringify(['Quantity', 'Value', 'Unit', 'Formula']), 'table header cells');
    const al = await t.evaluate(tb => [...tb.querySelectorAll('tbody tr:first-child td')].map(td => td.style.textAlign));
    ok(JSON.stringify(al) === JSON.stringify(['left', 'right', 'center', 'left']), 'cells aligned as the delimiter row says', al);
    ok(await t.evaluate(tb => [...tb.querySelectorAll('th')].every(th => th.getAttribute('scope') === 'col' && th.style.textAlign)), 'header cells have scope=col and the column alignment');
    ok(await t.locator('tbody tr').count() === 4 && (await t.locator('tbody tr').nth(3).locator('td').nth(1).textContent()) === 'a | b', 'an escaped pipe stays inside its cell');
    ok(await t.locator('tbody tr').nth(0).locator('td').nth(3).locator('.katex').count() === 1 && await t.locator('tbody tr').nth(2).locator('td').nth(1).locator('code').count() === 1, 'inline math and code inside cells');
    const thBg = await t.evaluate(tb => [getComputedStyle(tb.querySelector('th')).fontWeight, getComputedStyle(tb.querySelector('th')).backgroundColor]);
    ok(Number(thBg[0]) >= 600 && thBg[1] === 'rgb(221, 231, 223)', 'header is bold on --rule2', thBg);

    // the wide table scrolls inside the reply; the chat does not scroll sideways
    const wide = await page.evaluate(() => { const w = document.querySelectorAll('#reply .cf-table')[1], log = document.querySelector('.aip-log'); return { sw: w.scrollWidth, cw: w.clientWidth, ox: getComputedStyle(w).overflowX, lsw: log.scrollWidth, lcw: log.clientWidth }; });
    ok(wide.sw > wide.cw + 20 && wide.ox === 'auto', 'the wide table scrolls sideways in its wrapper', wide);
    ok(wide.lsw <= wide.lcw + 1, 'the chat itself does not scroll sideways', wide);

    // text, lists, code
    const txt = await page.evaluate(() => document.getElementById('reply').innerText);
    ok(txt.includes('Prices like $5 and $10 stay text, and so does $x$.'), '"$5 and $10" and \\$x\\$ stay plain text');
    ok(await page.evaluate(() => [...document.querySelectorAll('#reply p')].some(p => p.textContent.includes('Prices like $5 and $10') && p.querySelectorAll('.katex').length === 2)), 'that paragraph has just its two formulas');
    ok((await page.textContent('#reply em')) === 'assumed' && (await page.textContent('#reply strong')) === 'beam check', 'bold and italic');
    ok(await count(page, '#reply h3') === 1 && await count(page, '#reply ol > li') === 3 && await count(page, '#reply ol > li > ul > li') === 2, 'heading, numbered list with a nested bullet list');
    ok((await page.textContent('#reply pre.cf-pre')) === 'const M = w * L ** 2 / 8;  // $x$ and **not bold**' && await count(page, '#reply pre .katex, #reply pre strong') === 0, 'code block keeps $ and ** as typed');
    ok(await count(page, '#reply blockquote') === 1, 'blockquote');

    // nothing the model wrote became markup
    await page.waitForTimeout(300);
    ok(await page.evaluate(() => window.__pwned) === undefined, 'window.__pwned is undefined');
    ok(await count(page, '#reply img, #reply script, #reply iframe, #reply a, #reply object, #reply embed, #reply circle, #reply form, #reply input') === 0, 'no img, script, iframe, a or other element from the text');
    ok(await page.evaluate(() => [...document.querySelectorAll('#reply svg')].every(s => s.closest('.katex'))), 'every svg is KaTeX\'s own drawing (e.g. the square root)', await count(page, '#reply svg'));
    const attrs = await page.evaluate(() => {
      const bad = [];
      for (const e of document.querySelectorAll('#reply *')) for (const a of e.attributes) {
        if (/javascript|pwned/i.test(a.value) || /^on/i.test(a.name) || ['href', 'src', 'srcset', 'xlink:href', 'action', 'formaction'].includes(a.name)) bad.push(e.tagName + ' ' + a.name + '=' + a.value);
        if (!e.closest('.katex') && !['class', 'scope', 'style', 'start'].includes(a.name)) bad.push('own element ' + e.tagName + ' ' + a.name);
      }
      return bad;
    });
    ok(attrs.length === 0, 'no link, event or source attributes anywhere; the module sets only class, scope, style and start', attrs);
    for (const a of ATTEMPTS) ok(txt.includes(a), 'shown as text: ' + a);
    const cellTxt = await page.evaluate(() => [...document.querySelectorAll('#reply .cf-table')[2].querySelectorAll('td')].map(td => td.textContent));
    ok(JSON.stringify(cellTxt) === JSON.stringify([ATTEMPTS[0], ATTEMPTS[1]]), 'attempts in table cells are text', cellTxt);
    const tex = await page.evaluate(() => { const p = [...document.querySelectorAll('#reply p')].find(x => x.textContent.startsWith('TeX that would')); return p ? [...p.querySelectorAll('.cf-math')].map(f => ({ text: f.textContent, links: f.querySelectorAll('a, [href]').length, err: f.querySelectorAll('.katex-error, [style*="color"]').length })) : null; });
    ok(tex && tex.length === 4 && tex.every(f => f.links === 0), '\\href, \\url, \\includegraphics, \\htmlClass are drawn without links or images', tex);
    ok(tex && tex[0].text.includes('\\href') && tex[1].text.includes('\\url') && tex[2].text.includes('\\includegraphics') && tex[3].text.includes('\\htmlClass'), 'KaTeX shows those commands as unsupported (trust is off)', tex && tex.map(f => f.text.slice(0, 40)));

    // light, then dark
    await page.evaluate(() => document.documentElement.scrollTop = 0);
    await page.locator('.aip').screenshot({ path: SHOTS.light });
    const color = () => page.evaluate(() => {
      const r = getComputedStyle(document.getElementById('reply')).color, k = document.querySelector('#reply .cf-math .katex'), fl = document.querySelector('#reply .katex .frac-line'), sv = document.querySelector('#reply .katex svg');
      return { reply: r, katex: getComputedStyle(k).color, frac: fl && getComputedStyle(fl).borderBottomColor, svg: sv && getComputedStyle(sv).fill, cellKatex: getComputedStyle(document.querySelector('#reply td .katex')).color, err: getComputedStyle(document.querySelector('#reply .katex [style*="204, 0, 0"]')).color };
    });
    const light = await color();
    ok(light.reply === 'rgb(23, 38, 43)' && light.katex === light.reply && light.cellKatex === light.reply && light.frac === light.reply, 'light: formulas, fraction lines and table formulas use the text color', light);
    ok(light.err === 'rgb(190, 48, 40)', 'light: unsupported TeX commands use --ng, not KaTeX\'s fixed red', light.err);
    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    await page.waitForTimeout(100);
    const dark = await color();
    ok(dark.reply === 'rgb(227, 236, 231)' && dark.katex === dark.reply && dark.cellKatex === dark.reply && dark.frac === dark.reply, 'dark: formulas inherit the light text color', dark);
    ok(!dark.svg || /currentcolor|rgb\(227, 236, 231\)/i.test(dark.svg), 'dark: KaTeX svg (square root) is drawn in the text color', dark.svg);
    ok(dark.err === 'rgb(255, 133, 125)', 'dark: unsupported commands readable in --ng', dark.err);
    const darkTh = await page.evaluate(() => getComputedStyle(document.querySelector('#reply th')).backgroundColor);
    ok(darkTh === 'rgb(36, 50, 53)', 'dark: table header on dark --rule2', darkTh);
    await page.locator('.aip').screenshot({ path: SHOTS.dark });
    await page.evaluate(() => { delete document.documentElement.dataset.theme; });

    const fr = await page.evaluate(() => {
      const el = document.createElement('div'); document.querySelector('.aip-log').appendChild(el);
      ChatFormat.render('| f |\n|---|\n| $\\frac{a}{b}$ |\n\nIn a sentence $\\frac{a}{b}$ here.', el);
      // height of the drawn formula in em of its own font size
      const h = sel => { const e = el.querySelector(sel + ' .katex-html .base'); return e ? +(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).fontSize)).toFixed(2) : 0; }, out = { cell: h('td'), text: h('p') };
      el.remove(); return out;
    });
    ok(fr.text > 0 && fr.cell > fr.text * 1.25, 'fractions in table cells are full size (\\displaystyle), not shrunk to text style (em)', fr);
    // render() never throws, and stays fast on long or hostile replies
    const odd = await page.evaluate(() => {
      const el = document.getElementById('reply'), bad = [];
      for (const v of [undefined, null, 42, {}, [], '', '$$', '\\[', '```', '|', '| a |\n|-|', '$\\frac{1}{', '$\\def\\a{\\a\\a}\\a$', '$\\rule{999em}{999em}$', '$' + 'x^'.repeat(3000) + '$', { toString() { throw new Error('x'); } }]) {
        try { if (ChatFormat.render(v, el) !== el) bad.push('did not return el for ' + String(typeof v)); } catch (e) { bad.push(String(e)); }
      }
      try { ChatFormat.render('x', null); ChatFormat.render('x', undefined); ChatFormat.render('x', {}); } catch (e) { bad.push('bad element: ' + e); }
      return bad;
    });
    ok(odd.length === 0, 'render() never throws on odd input or a missing element', odd);
    const caps = await page.evaluate(() => {
      const el = document.getElementById('reply'), out = {};
      ChatFormat.render('$\\def\\a{\\a\\a}\\a$ and $\\rule{999em}{999em}$', el);
      out.expand = el.querySelectorAll('.katex-error').length; out.ruleW = Math.max(...[...el.querySelectorAll('.katex .rule')].map(r => r.getBoundingClientRect().width), 0);
      ChatFormat.render('$' + 'x'.repeat(2500) + '$', el);
      out.longSrc = el.querySelectorAll('.cf-math-src').length; out.longKatex = el.querySelectorAll('.katex').length;
      return out;
    });
    ok(caps.expand === 1 && caps.ruleW < 20 * 16 * 1.3, 'macro expansion and sizes are capped (maxExpand, maxSize)', caps);
    ok(caps.longSrc === 1 && caps.longKatex === 0, 'a formula over 2,000 characters shows as source text', caps);
    const perf = await page.evaluate(reply => {
      const el = document.getElementById('reply'), out = {}, rep = (s, n) => s.repeat(Math.ceil(n / s.length)).slice(0, n);
      const cases = {
        reply: rep(reply + '\n\n', 200000),
        uniqueMath: Array.from({ length: 12000 }, (_, k) => `$a_{${k}}$`).join(' ').slice(0, 200000),
        pipes: '|'.repeat(200000),
        tableRows: '| a | b | c |\n|---|:-:|--:|\n' + rep('| 1 | **2** | $x$ |\n', 200000),
        mixed: rep('*_~`$\\|#>-1. ', 200000),
        paragraphs: rep('Plain text, some **bold**, `code`, and a price of $5.\n\n', 200000),
      };
      for (const [k, s] of Object.entries(cases)) { const t0 = performance.now(); ChatFormat.render(s, el); out[k] = Math.round(performance.now() - t0); }
      out.rows = el.querySelectorAll('tbody tr').length; ChatFormat.render(cases.tableRows, el); out.rows = el.querySelectorAll('tbody tr').length; out.note = (el.querySelector('.cf-note') || {}).textContent;
      ChatFormat.render(cases.uniqueMath, el); out.drawn = el.querySelectorAll('.cf-math').length; out.source = el.querySelectorAll('.cf-math-src').length;
      return out;
    }, REPLY).catch(e => ({ error: String(e) }));
    console.log('   timings (ms): ' + JSON.stringify(perf));
    ok(!perf.error && ['reply', 'uniqueMath', 'pipes', 'tableRows', 'mixed', 'paragraphs'].every(k => perf[k] < 1000), '200 KB replies render in well under a second (ms)', perf);
    ok(perf.rows === 200 && /more rows not shown/.test(perf.note || ''), 'tables are capped at 200 rows with a note', { rows: perf.rows, note: perf.note });
    ok(perf.drawn === 500 && perf.source > 0, 'at most 500 formulas are drawn per reply; the rest show as source', { drawn: perf.drawn, source: perf.source });
    ok(st.other.length === 0, 'no other network requests', st.other);
    ok(st.errors.length === 0, 'no page or console errors', st.errors);
    ok(await page.evaluate(() => window.__pwned) === undefined, 'still not pwned');
    await ctx.close();
  }

  // ---------- offline: formulas stay as source, then load on a later try ----------
  {
    const { page, ctx, st } = await open(b, { js: 'abort', css: 'abort' });
    await show(page, REPLY);
    const r = await page.evaluate(() => new Promise(res => setTimeout(() => ChatFormat.loadKatex().then(() => 'resolved', e => 'rejected: ' + e.message).then(res), 300)));
    ok(r.startsWith('rejected'), 'offline: loadKatex() rejects', r);
    ok(await count(page, '#reply .cf-math-src') === FORMULAS && await count(page, '#reply .katex') === 0, 'offline: formulas show as their source', await count(page, '#reply .cf-math-src'));
    ok(await count(page, 'script[src], link[rel="stylesheet"]') === 0, 'offline: the failed tags are removed');
    ok(st.errors.every(e => /Failed to load resource|ERR_INTERNET_DISCONNECTED/.test(e)), 'offline: no errors but the failed downloads (no unhandled rejection)', st.errors);
    st.js = 'ok'; st.css = 'ok';
    const again = await page.evaluate(() => ChatFormat.loadKatex().then(() => 'resolved', e => 'rejected: ' + e.message));
    ok(again === 'resolved' && await count(page, '#reply .cf-math') === FORMULAS && await count(page, '#reply .cf-math-src') === 0, 'back online: a later loadKatex() draws the formulas still waiting', again);
    await ctx.close();
  }

  // ---------- a tampered KaTeX file is refused by its checksum ----------
  {
    const { page, ctx } = await open(b, { js: 'tamper' });
    await show(page, REPLY);
    const r = await page.evaluate(() => ChatFormat.loadKatex().then(() => 'resolved', e => 'rejected'));
    ok(r === 'rejected' && await page.evaluate(() => window.__tampered === undefined && window.katex === undefined), 'a KaTeX script that does not match its integrity hash does not run', r);
    ok(await count(page, '#reply .cf-math-src') === FORMULAS, 'tampered: formulas stay as source');
    await ctx.close();
  }

  // ---------- KaTeX given by the page (window.katex) or by setKatex ----------
  {
    const { page, ctx, st } = await open(b, {});
    await page.addScriptTag({ path: path.join(KDIR, 'dist/katex.min.js') });
    await page.addStyleTag({ path: path.join(KDIR, 'dist/katex.min.css') });
    st.hits.length = 0;
    await show(page, REPLY);
    ok(await count(page, '#reply .cf-math') === FORMULAS && await count(page, '#reply .cf-math-src') === 0, 'window.katex is used at once when present');
    ok(st.hits.filter(h => h.endsWith('.js')).length === 0, 'no KaTeX download when the page already has it', st.hits);
    await ctx.close();
  }
  {
    const { page, ctx, st } = await open(b, { js: 'hold', css: 'hold' });
    await show(page, 'Area $A = b h$ and\n\n$$x^2$$');
    const r = await page.evaluate(() => {
      const seen = [];
      const ok = ChatFormat.setKatex({ render(tex, el, opt) { seen.push({ tex, opt }); el.textContent = 'K[' + tex + ']'; } });
      return { ok, seen, text: document.getElementById('reply').textContent, src: document.querySelectorAll('#reply .cf-math-src').length };
    });
    ok(r.ok && r.src === 0 && r.text === 'Area K[A = b h] andK[x^2]', 'setKatex() draws the formulas still waiting, without parsing again', r);
    const want = { throwOnError: false, trust: false, strict: 'ignore', maxSize: 20, maxExpand: 200 };
    ok(r.seen.length === 2 && r.seen.every(s => Object.keys(want).every(k => s.opt[k] === want[k])) && r.seen[0].opt.displayMode === false && r.seen[1].opt.displayMode === true, 'KaTeX gets displayMode, throwOnError false, trust false, strict ignore, maxSize 20, maxExpand 200', r.seen);
    st.release();
    await ctx.close();
  }

  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  console.log(`Screenshots: ${SHOTS.light}, ${SHOTS.dark} (and ${SHOTS.source}, before KaTeX loads)`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('FAIL the browser test stopped: ' + (e && e.stack || e)); process.exit(1); });
